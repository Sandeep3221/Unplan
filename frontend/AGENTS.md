<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Unplan frontend conventions

### Design tokens and theming

- Define semantic color tokens in `src/app/globals.css` (`--canvas`, `--surface`, `--surface-subtle`, `--surface-tint`, `--ink`, `--ink-secondary`, `--ink-muted`, `--border`, `--border-strong`, `--accent`, `--accent-hover`, `--accent-soft`, `--accent-ink`, `--success`, `--danger`).
- Use Coral Vermilion (`--accent`: `#c83b26` light, `#f0644e` dark) as the single primary brand accent across public, auth, onboarding, and member pages.
- Support both light and dark modes via `@media (prefers-color-scheme: dark)` and `[data-theme]` overrides toggled by `src/components/layout/theme-toggle.tsx`.
- Keep corner radii consistent: `rounded-full` for buttons and filter pills, `rounded-xl` for form inputs and controls, `rounded-2xl` for cards, panels, and media frames.
- Use documented z-index constants from `src/lib/z-index.ts` instead of arbitrary `z-*` values.

### Typography, iconography, and assets

- Self-host `Plus Jakarta Sans` (`--font-plus-jakarta`) and `JetBrains Mono` (`--font-jetbrains-mono`) via `next/font/local` from `src/app/fonts/` in `src/app/layout.tsx`.
- Use `@phosphor-icons/react` in Client Components and `@phosphor-icons/react/ssr` in Server Components. Map activity interests and categories through `src/lib/interests.tsx`. Do not use emoji icons or hand-rolled SVG icon paths.
- Keep static lifestyle photography under `public/images/` and render with `next/image`. Do not overlay badges or tags on photography.

### Motion and accessibility

- Wrap the app in `MotionProvider` (`MotionConfig reducedMotion="user"`) and keep `motion/react` animations inside `'use client'` leaf components (`src/components/ui/motion-primitives.tsx`).
- Animate only `transform` and `opacity` and honor `prefers-reduced-motion`.
- Maintain explicit label-above-input form structure (`src/components/ui/field.tsx`), visible focus rings, `44px+` mobile touch targets, and WCAG AA contrast in both themes.

### Mobile-first authenticated UX and state discipline

- Design authenticated member surfaces (`MemberShell`, `ExperienceBrowser`, `HostWizard`, `MemberMyActivities`, `HostParticipantsSheet`, `MemberCommunities`, `CommunityCreateForm`, `MemberProfile`, `ProfileEditor`, `MessagingWorkspace`, `NotificationsCentre`, `NotificationPreferencesView`, `SafetyPortal`, `ReportSheet`, `/experiences/[slug]`, `/communities/[slug]`, `/users/[username]`, `/messages`, `/notifications`, `/safety`, `/guidelines`) primarily for `390px` mobile width, adapting cleanly to tablet (`768px`) and desktop (`1440px`). Admin staff routes under `/admin` (`AdminShell`) intentionally use higher-density operational tables and confirmation dialogs, kept separate from the 5-tab consumer bottom navigation.
- Keep `MemberShell` compact (`h-14` mobile header with town indicator, notification bell, and messages button + `58px` safe-area-aware 5-tab bottom navigation bar on `< md`: `Discover`, `Clubs`, `Host`, `Activities`, `Profile`, with a 1-tap `Nearby`/`Explore` switch on `Discover`; 6 single-line pill nav items on `>= md`).
- Prefer photography-first `4:3` borderless `LiveExperienceCard` layouts and hairline-divided sections over nested bordered SaaS cards. Keep bookmark buttons in card metadata rows rather than floating badges over photos, and avoid nested interactive links/buttons.
- Use progressive disclosure (`Mobile Filter Bottom Sheet` on `< md`, compact inline toolbar on `>= md`) instead of stacking multiple filter dropdowns on mobile.
- Maintain strictly mutually exclusive `loading`, `error`, `empty`, and `success` UI states (`LoadState = "loading" | "error" | "success"`). Never render empty-state messaging when an API request has failed.

### Feature boundaries and honest placeholders

- Keep Neon Auth calls in `src/components/features/auth-form.tsx` (preserving safe `?next=` return redirects via `safeReturnPath`), account API calls in `src/services/account.ts`, Experience & Participation API calls in `src/services/experiences.ts`, Communities API calls in `src/services/communities.ts`, Messaging API calls in `src/services/messaging.ts`, Notification API calls in `src/services/notifications.ts`, Trust & Safety API calls in `src/services/safety.ts`, Admin Console API calls in `src/services/admin.ts`, Realtime signal subscriptions in `src/lib/realtime/client.ts`, and optional Web Push registration in `src/lib/push/client.ts` + `public/sw.js` (never requesting browser notification permission outside explicit user action in notification settings).
- Keep UTC-to-local date formatting centralized in `src/lib/date-time.ts` so experience and community timestamps store in UTC and render in the user's browser timezone.
- Fetch authorized private or draft media (`fetchAuthorizedCoverBlobUrl()`, `AuthorizedMediaImage` backed by `fetchAuthorizedApiBlobUrl()`) using `authClient.token()` and `URL.createObjectURL`, revoking object URLs on unmount, rather than storing or passing bearer tokens in image URLs.
- Keep illustrative landing previews explicitly labeled as previews (`ExperienceCard`), and render published experiences with `LiveExperienceCard` (`src/components/features/experience-card.tsx`) showing actual confirmed participant counts, availability, optional attendee avatars, and bookmark controls. Do not fabricate participant counts, reviews, or popularity metrics.
- Protect private meeting points (`meetingPoint`, `latitude`, `longitude`): render them only through authenticated host/confirmed participant responses (`ExperienceParticipationPanel`, `MemberMyActivities`), never in public SSR metadata.
- Avoid em-dashes (`—`) and en-dashes (`–`) in visible UI copy; use regular hyphens (`-`), colons, commas, or periods.


### Production pages and browser checks

- Keep the CSP nonce on request-rendered page scripts. Use the existing root service worker for offline fallback and Web Push. Never cache authenticated responses, restricted media or credentials.
- Verify visual changes in both themes and at a narrow and wide breakpoint. Protect the production browser build with fixture-only Playwright checks and label live-provider evidence separately.
