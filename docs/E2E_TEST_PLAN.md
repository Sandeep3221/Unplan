# End-to-end verification

Use a current build, an isolated Neon branch with separate Auth, an isolated private bucket and a dedicated Realtime endpoint. Use on-boarded staff and dedicated member A, member B, and outsider accounts. Use unique test titles and synthetic photos. Keep browser traces private and redact authorization headers, cookies, sealed capabilities and sensitive report evidence. Keep production accounts and data outside this exercise.

## Repeatable automated checks

Run backend npm test for PGlite migrations and HTTP regressions with mock EdDSA identities, object storage, Realtime and Web Push. PGlite's socket adapter uses an embedded PostgreSQL session. It cannot establish independent Neon connection behavior. Run frontend npm test for token and onboarding unit checks and npm run test:e2e after building against the example.test fixtures used by CI. Browser CI covers public navigation, sessionless protected routes, layout, accessible form controls and the service worker.

For Phase 9G layout regressions, run `npm run test:e2e -- --config playwright.visual.config.ts` from `frontend`. The separate Next app listens on loopback and uses test-only responses for populated, loading, empty and error states. It imports the shipped UI and leaves production authentication on the production server. Use `UNPLAN_VISUAL_CAPTURE=after` to write screenshots under `frontend/test-results/phase-9g/after`. The checks cover narrow navigation, overlapping controls, filter focus, safe-area spacing, text scaling, chat and dialog layout, contrast and scrollable admin tables. Use the staging suite for live accounts and a physical device for keyboard, cutout and standalone PWA behavior.

| Isolated check | Status | Evidence |
| --- | --- | --- |
| Fresh migrations, authenticated API contracts, storage/realtime/push test doubles | PASS | Initial 12 backend regressions, including signed JWT claims, capacity, private communities, messaging and admin/safety. |
| Browser checks against production build | PASS | 15/15 in installed Edge with test-only Auth/API origins. Covers public widths and themes, signed-out route protection, accessible inputs and worker offline behavior. |

Run npm run test:e2e with UNPLAN_E2E_ORIGIN set to an approved staging frontend to select the live browser smoke suite. Supply UNPLAN_E2E_MEMBER_EMAIL and UNPLAN_E2E_MEMBER_PASSWORD for a verified member, and UNPLAN_E2E_STAFF_EMAIL and UNPLAN_E2E_STAFF_PASSWORD for dedicated verified staff. Those cases were prepared but not run. The remaining scenarios below are operator-driven staging checks.

## Live read-only probes

| Status | Check | Evidence |
| --- | --- | --- |
| PASS | Configured Neon PostgreSQL | A SELECT via the configured connection succeeded and found the Phase 8 AdminAuditLog table. No migrations were run. |
| PASS | Configured Neon Auth signing keys | Public JWKS endpoint returned signing keys. No sign-in or authenticated session was tested. |
| PASS | Configured object bucket access | Signed HeadBucket succeeded. Upload, private access and replacement were not tested. |
| PASS | Configured Neon Realtime query acceptance | Conversation, inbox, and notification subscriptions received initial snapshots over WSS for synthetic IDs. No activity was generated, so update delivery, renewal and revocation remain NOT RUN. |

## Live staging checks

| Status | Check | Steps and expected result |
| --- | --- | --- |
| NOT RUN | Neon Auth and onboarding | Register A with a fresh inbox. Attempt a guarded page before verification. Verify the actual email, sign in, complete onboarding and reload Discover. Sign out, verify a protected browser route redirects, and verify expired JWT rejection. Exercise password recovery and Google sign-in if enabled. Login must set secure cookies via HTTPS, and application API calls must use signed JWTs. |
| NOT RUN | Live PostgreSQL and independent transactions | On an approved scratch branch, review migration status, migrate and seed. Check readiness, then publish a future one-seat plan. Send two independent requests at the same time and require one confirmation, one full response and a count of one. Repeat for approval and a concurrent capacity reduction. Run two bootstrap commands on different accounts on a fresh branch and require exactly one promotion and audit record. |
| NOT RUN | Experience and live storage | Create a draft, request its cover before publish as B, upload a JPEG with EXIF, then publish and read as B. Confirm draft denial, metadata stripping, rejection of oversize and non-image content, verified replacement, and direct bucket access denial. Repeat avatar, cover, private post photo and attachment reads with allowed and denied sessions. |
| NOT RUN | Instant and approval participation | Join an instant plan as B. Request another plan and wait for A to approve. Confirm the exact meeting point appears only for host and confirmed participants and disappears after removal or leave. Check bookmark removal and direct URL behavior. |
| NOT RUN | Communities and private isolation | Create a private club as A. Approve B. Add a post, photo and comment and create a club plan. Confirm the outsider cannot enumerate membership or read the items. Remove B and repeat route, REST, media, saved-list, conversation, attachment and notification checks with the same JWT. |
| NOT RUN | Direct and group messaging | Send a direct request from A to B. Accept it and exchange messages and an attachment. Open a club and an experience chat. Reload, page older history, retry one send with the same mutation ID, edit and delete. Confirm ordered persistence, no duplicate and proper blocked-user behavior. |
| NOT RUN | Realtime WebSocket | Open two windows with A and B, keep Network open, send a message, then edit it and send a notification. Verify the successful WSS connection, acknowledged subscriptions and an update frame followed by REST reconciliation. Repeat while deliberately blocking WSS and require REST polling. Record polling and WSS independently. |
| NOT RUN | Realtime renewal and reconnection | Keep both windows open past descriptor expiry and verify a new descriptor request and subscription renewal without a duplicate. Disable networking, write with the other session, reconnect and confirm reconciliation across the missed interval. Verify browser logout closes subscriptions. |
| NOT RUN | Realtime revocation | Keep an existing WSS subscription open during removal, blocking, content hiding and suspension. Produce later updates as an allowed user. Verify the old capability stops receiving protected changes, REST denies access, and descriptor renewal denies access. Inspect the open subscription separately from the normal UI. |
| NOT RUN | Background workers and restart | With optional push off, create messages and reactions, check committed notification rows, grouping counts and read states. Interrupt a staging worker after it claims work, restart another instance after expiry and verify eventual completion without duplicate in-app updates. Repeat with a simulated push outage. |
| NOT RUN | Scheduled reminders | Use a staging experience with the one-hour reminder due soon. Confirm host/active participant delivery. Move the start date after claiming another reminder and verify the old schedule cannot send. Cancel an experience before due time and confirm no reminder. |
| NOT RUN | Browser service worker and Web Push | Over staging HTTPS, confirm one worker at root, install the app, check icon and offline navigation. Enable push if configured and trigger an alert. Confirm generic payload and same-origin click destination, disabled preferences and that failure preserves the in-app record. |
| NOT RUN | Admin, reporting, moderation and appeals | Report a synthetic message. Confirm ordinary users cannot read evidence, staff permissions are tiered and an attempt to self-promote fails. Hide the message, suspend B, and require denial of member endpoints with the existing JWT while B can file an appeal. Resolve as eligible staff and verify the audit trail. Exercise verified staff second factor before privileged access when assurance is implemented. |
| NOT RUN | Authenticated responsive and accessible UI | Review Discover, hosting, clubs, feeds, chat, notifications, profile, safety and staff screens at 360, 390, 430, 768, 1024 and 1440 CSS px, in both themes. Test keyboard focus, reduced motion, dialogs, chat composer with a real mobile keyboard and safe areas. Capture only synthetic data. |
