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

Keep the member shell and TanStack Query provider in their persistent App Router layouts. Use named route leaves for feature code and identity-scoped keys for member data. Reauthorize restricted resources when reopening them and clear affected state on logout and access changes.

### Design tokens and theming

- Define semantic color tokens in `src/app/globals.css` (`--canvas`, `--surface`, `--surface-subtle`, `--surface-tint`, `--ink`, `--ink-secondary`, `--ink-muted`, `--border`, `--border-strong`, `--accent`, `--accent-hover`, `--accent-soft`, `--accent-ink`, `--success`, `--danger`).
- Use Coral Vermilion (`--accent`: `#c83b26` light, `#f0644e` dark) as the single primary brand accent across public, auth, onboarding, and member pages.
- Support both light and dark modes via `@media (prefers-color-scheme: dark)` and `[data-theme]` overrides toggled by `src/components/layout/theme-toggle.tsx`.
- Use `rounded-xl` for buttons, fields and mobile media frames, and `rounded-2xl` for larger desktop panels and sheets. Reserve full rounding for avatars, count badges and switches.
- Use `--border` for dividers and `--border-control` for form controls that depend on a visible outline. Use `--accent-ink` and `--danger-ink` on their matching solid fills in both themes.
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
- Keep the compact member header to the full brand, Messages and Notifications on phones. Put theme, sign-out and role-gated staff access in Profile. At tablet widths keep all five desktop destinations visible and let the labels carry navigation until the icons fit.
- Use 16px phone gutters. Align scrollable rails to that inset and let their overflow scroll inside the rail. Keep the five equal-width tabs (`Discover`, `Clubs`, `Host`, `Activities`, `Profile`) in one 56px row, plus the divider and bottom inset. Use `--member-nav-height` for main padding and sticky form offsets. Thread routes use their own safe-area-aware composer.
- Keep frequent controls at 44px or larger on phones, including icon actions and close controls. Use 16px text in mobile form fields, allow long names and status rows to wrap, and return sticky form actions to document flow on short viewports.
- Prefer photography-first `4:3` borderless `LiveExperienceCard` layouts and hairline-divided sections over nested bordered SaaS cards. Keep bookmark buttons in card metadata rows rather than floating badges over photos, and avoid nested interactive links/buttons.
- Use progressive disclosure (`Mobile Filter Bottom Sheet` on `< md`, compact inline toolbar on `>= md`) instead of stacking multiple filter dropdowns on mobile.
- Keep town context and Nearby/Explore together in discovery. Use one search field, one filter action and one category rail. Show active filters and keep staged changes reversible.
- Use the shared native `Modal` for blocking dialogs. Give the dialog an accessible name, keep a visible close or cancel action, and bound the scrollable panel by the dynamic viewport and safe areas. Use real buttons for filters with `aria-pressed`.
- Maintain strictly mutually exclusive `loading`, `error`, `empty`, and `success` UI states (`LoadState = "loading" | "error" | "success"`). Never render empty-state messaging when an API request has failed.

### Feature boundaries and honest placeholders

- Keep Neon Auth calls in `src/components/features/auth-form.tsx` (preserving safe `?next=` return redirects via `safeReturnPath`), account API calls in `src/services/account.ts`, Experience & Participation API calls in `src/services/experiences.ts`, Communities API calls in `src/services/communities.ts`, Messaging API calls in `src/services/messaging.ts`, Notification API calls in `src/services/notifications.ts`, Trust & Safety API calls in `src/services/safety.ts`, Admin Console API calls in `src/services/admin.ts`, Realtime signal subscriptions in `src/lib/realtime/client.ts`, and optional Web Push registration in `src/lib/push/client.ts` + `public/sw.js` (never requesting browser notification permission outside explicit user action in notification settings).
- Keep UTC-to-local date formatting centralized in `src/lib/date-time.ts` so experience and community timestamps store in UTC and render in the user's browser timezone.
- Fetch authorized private or draft media (`fetchAuthorizedCoverBlobUrl()`, `AuthorizedMediaImage` backed by `fetchAuthorizedApiBlobUrl()`) using the shared bearer-token manager and `URL.createObjectURL`. Keep blobs scoped to mounted views, defer offscreen requests, and revoke object URLs when the last consumer unmounts. Keep bearer tokens out of image URLs.
- Keep illustrative landing previews explicitly labeled as previews (`ExperienceCard`), and render published experiences with `LiveExperienceCard` (`src/components/features/experience-card.tsx`) showing actual confirmed participant counts, availability, optional attendee avatars, and bookmark controls. Do not fabricate participant counts, reviews, or popularity metrics.
- Protect private meeting points (`meetingPoint`, `latitude`, `longitude`): render them only through authenticated host/confirmed participant responses (`ExperienceParticipationPanel`, `MemberMyActivities`), never in public SSR metadata.
- Avoid em-dashes (`—`) and en-dashes (`–`) in visible UI copy; use regular hyphens (`-`), colons, commas, or periods.


### Production pages and browser checks

- Keep the CSP nonce on request-rendered page scripts. Use the existing root service worker for offline fallback and Web Push. Never cache authenticated responses, restricted media or credentials.
- Verify visual changes in both themes and at a narrow and wide breakpoint. Protect the production browser build with fixture-only Playwright checks and label live-provider evidence separately.
- Run `npm run test:e2e -- --config playwright.visual.config.ts` for the loopback visual fixtures. The fixture app is under `tests/visual-app` and is separate from the production route tree. Use `UNPLAN_VISUAL_CAPTURE=after` to save review screenshots. Browser emulation can check shorter viewports and synthetic insets. Record physical keyboard and installed PWA behavior only when verified on devices.
