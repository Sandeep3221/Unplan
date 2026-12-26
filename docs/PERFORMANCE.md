# Phase 9H performance engineering

## Production-build comparison

Headless Edge ran the original and Phase 9H production builds through `next start` on loopback at 390×844 and 1440×844. Playwright supplied a session signed with a fixture-only secret and intercepted auth and API traffic. Express API fixtures added an 80 ms response delay. Timings measure navigation initiation through the first visible result heading. Each table entry is one local observation. The comparison excludes live Render boot time, WAN latency and Neon query execution.

| Step | Mobile before | Mobile after | Desktop before | Desktop after | API and auth calls before → after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold Discover | 1,601 ms | 558 ms | 1,315 ms | 557 ms | 10 → 10 |
| First Clubs visit | 720 ms | 274 ms | 427 ms | 284 ms | 10 → 1 |
| Warm Discover | 431 ms | 52 ms | 427 ms | 87 ms | 10 → 0 |
| Warm Clubs | 397 ms | 82 ms | 417 ms | 76 ms | 10 → 0 |
| Second warm Discover | 380 ms | 74 ms | 386 ms | 84 ms | 10 → 0 |

| Browser measure over five steps | Before | After |
| --- | ---: | ---: |
| Express API calls | 40 | 9 |
| Dedicated JWT calls | 10 | 1 |
| Browser Neon session check | 0 | 1 |
| Profile requests | 5 | 1 |
| Categories and locations, each | 5 | 1 |
| Realtime descriptor requests, each global scope | 5 | 1 |
| Initial Discover JavaScript transfer | 426,992 B | 350,887 B |
| Cumulative JavaScript transfer through Clubs | 426,992 B | 364,539 B |
| Profile skeleton, mobile | 1,201 ms | 361 ms |
| Profile skeleton, desktop | 1,173 ms | 370 ms |
| Public fixture image requests | 2 | 2 |

The fixtures return disabled Realtime descriptors, so this comparison measures descriptor requests and the REST fallback. A mocked SDK test verifies initial reconciliation, hidden-tab behavior and revocation cleanup. The production fixture also verifies that offscreen private covers wait until they approach the viewport and that leaving the route revokes their object URLs. The public images were requested once each in both runs. CDP recorded 22 script files with coverage before and 24 after across five steps. Executed function counts went from 1,971 to 2,244 on mobile and 2,049 to 2,328 on desktop. The final run also recorded 158 ms of cumulative script time on mobile and 193 ms on desktop. Baseline CPU timing was unavailable.

The original shared leaf recreated the shell, profile and unread listeners on every section change, and screen data waited for the profile. The installed Neon Auth SDK deduplicates overlapping identical HTTP calls. Its session cache does not track reuse of the dedicated JWT by JWT expiry. The member leaf also statically imported the major screens. Phase 9H shares the verified session boundary and profile, starts independent catalog and page data without waiting on badges, and loads route-specific modules through the named App Router routes. The JWT manager refreshes 15 seconds before expiry and backs off briefly after failure. It permits one replay of an authorized read with a replacement JWT.

Fixture Express calls took roughly 84–115 ms across the measurements, including the injected 80 ms delay and browser interception. Warm navigation spent zero time on fixture application API responses. The remaining warm time includes Next.js client navigation, browser rendering and Playwright observation. Intermediate runs recorded some warm route transitions above 200 ms even with zero API calls. The final build prefetches a previously visited Discover or Clubs route when its safe query data is fresh and browser data saving is off. Cold navigation also includes local Next.js document rendering, initial transfers, hydration and required authentication and location-dependent data. A live provider session is required to separate Render boot, regional network and pool latency at production scale.

## Backend and worker observations

- The normal `/account/me` route reads the parent `User` once, down from the identity lookup followed by a profile lookup. Profile relations still load as required. A signed fixture asserts the current route's parent lookup count and response shape.
- Onboarded endpoints reuse the account record loaded by the same JWT-authorized request. The unread badge now uses one authorization-filtered aggregate after the account lookup. The messaging fixture counted two database reads for the complete badge endpoint. Its PGlite plan used `Message_conversationId_seq_idx` for the sequence range. A read-only Neon probe confirmed that index in a separate message-count plan with a synthetic conversation ID and verified messaging and outbox schema presence.
- Experience, club and activity listings derive exact totals where the terminal page determines them and retain the count query for other pages. Discovery and bookmarked experience queries select their public response fields. Existing authorization predicates and response envelopes apply to all paths.
- Active threads reconcile with sequence and change timestamps. The backend returns new, edited and tombstoned messages within a 250-position scan window, with a bounded tail refresh for large gaps. REST polling still functions without a Realtime connection. In-app notifications still commit within the outbox-owned transaction.
- The configured 5-second outbox and 30-second reminder intervals allow approximately 14 idle claim attempts per minute per process. The audit found no production idle contention measurement to justify lengthening either interval. The worker keeps its startup, leases, retries, scheduling and shutdown behavior.

## Reproduction and limits

Build the frontend with `NEXT_PUBLIC_API_URL=https://api.example.test/api/v1`, `NEXT_PUBLIC_SITE_URL=https://unplan.example.test`, and the fixture auth configuration in `frontend/playwright.config.ts`. Run `npm run test:e2e -- member-performance` with the desired Playwright Chromium channel, such as `UNPLAN_BROWSER_CHANNEL=msedge`. The regression tests assert request counts, shell lifetime, cache invalidation, restricted navigation, logout, image lifecycle and mobile history scroll restoration. The measurement run writes `performance.json` attachments. The baseline toggle `UNPLAN_PERF_BASELINE=1` supports comparison against an original production build.

The only added direct runtime dependency is `@tanstack/react-query` 5.108.7. No migration, environment change or hosting change is required. Live authenticated Render and Neon timings, live WSS renewal and revocation, and physical-device behavior remain unverified. Existing production launch gates still apply.

## Verification

- Both apps passed lint, type checks and production builds. Both npm audits found zero vulnerabilities. Prisma schema validation passed, and backend HTTP tests covered `200` liveness and `200` and `503` readiness. The fixture still emits the existing pg concurrent-query deprecation warning.
- Eight frontend unit tests and twelve isolated backend tests passed. Production Playwright passed 21 public cases and eight member cases. The 67 visual fixtures were verified across the main run and targeted reruns. Reviewed production screenshots at 390 and 1440 pixels.
- Phase 9H captures are under `frontend/test-results/phase-9h` and `frontend/test-results/phase-9h-production`. The legacy visual runner initially wrote to the Phase 9G capture directory. The affected 57 captures were regenerated from the original source and restored to that directory.

# Phase 9I live measurements

Taken from India on 26 December 2026 before deployment of this phase. API values are medians over a reused connection.

| Live request | Time |
| --- | ---: |
| First API request after a quiet spell | 24,500 ms |
| `/health`, no database query | 305 ms |
| `/ready`, one query | 514 ms |
| `/categories` | 613 ms |
| `/experiences?limit=12`, no plans | 2,683 ms |

| Reading Discover from Neon on a development machine in India | Before | After |
| --- | ---: | ---: |
| First read | 1,168 ms | 249 ms |
| Later reads | 337 ms | 115 to 151 ms |

Statement counts come from an isolated PGlite database with 14 plans and three clubs of about 500 chat members.
