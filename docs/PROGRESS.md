# Progress

## Phase 1

The project owner confirmed that the Next.js frontend, Express backend, Prisma and Neon PostgreSQL were working before Phase 2 began.

## Phase 2 implementation

- Added Neon managed Better Auth handlers, email/Google sign-in interfaces, verification/recovery, member route protection, and JWT verification in Express.
- Added user profile schema, initial additive migration, idempotent location and interest seed, identity synchronization, username availability, and profile endpoints.

## Phase 3A UI/UX transformation

- Redesigned the frontend with neutral light/dark themes, Coral Vermilion accent, self-hosted `Plus Jakarta Sans` and `JetBrains Mono`, `@phosphor-icons/react`, `motion/react` animations, asymmetric landing page, redesigned auth screens, 3-step onboarding wizard, and responsive member shell.

## Phase 3B Experience Engine implementation

- **Database & Seed:** Added `Category`, `Experience`, and `ExperienceMedia` models, enums (`ExperienceType`, `ExperienceStatus`, `JoiningMethod`), integrity CHECK constraints, and discovery indexes in `backend/prisma/schema.prisma` and additive migration `20261214000200_experience_engine`. Extended `backend/prisma/seed.ts` to upsert 11 active categories alongside locations and interests.
- **Neon Object Storage & Image Pipeline:** Installed `@aws-sdk/client-s3`, `sharp`, and `multer` in `backend/`. Implemented `src/lib/storage.ts` (path-style S3 client for Neon Object Storage), `src/lib/image.ts` (magic-byte format validation, dimension/pixel limits, EXIF/GPS stripping), and `src/middleware/rate-limit.ts`.
- **Experience Backend Module:** Implemented `backend/src/modules/experiences/` (validation, service, controller, routes) and shared member/onboarding guards in `src/modules/auth/member.ts`, supporting drafts, atomic publish/cancel transitions, draft deletion with storage cleanup, cover upload/replacement/removal, public discovery filtering/pagination, and private field protection.
- **Frontend Experience Interfaces:** Built the 5-step Host Experience wizard (`src/components/features/host-wizard.tsx`), Discover and Explore discovery views (`src/components/features/experience-browser.tsx`), public shareable Experience Details page (`src/app/experiences/[slug]/page.tsx`), and My Activities host management dashboard (`src/components/features/member-my-activities.tsx`).

## Phase 3C mobile-first design refinement

- **Mobile-First Member Shell & Cards:** Refined `MemberShell` (`src/components/features/member-shell.tsx`) with a compact `56px` mobile top bar showing current town context, safe-area-aware 5-tab mobile bottom bar with top active bar, and refined `4:3` photography-first `LiveExperienceCard` (`src/components/features/experience-card.tsx`).
- **Discover & Explore Bottom Filter Sheet:** Redesigned `ExperienceBrowser` (`src/components/features/experience-browser.tsx`) with a compact header, search bar, horizontally scrollable `.no-scrollbar` category strip, staged mobile filter/sort bottom sheet (`< md`), compact desktop toolbar (`>= md`), and strictly mutually exclusive `loading | error | empty | success` states (fixing simultaneous error + empty state rendering).
- **Host, My Activities, Profile & Details:** Refined `HostWizard` (`src/components/features/host-wizard.tsx`) with mobile borderless layout, quick schedule presets, and sticky mobile action bar; refined `MemberMyActivities` (`src/components/features/member-my-activities.tsx`), `MemberProfile` (`src/components/features/member-profile.tsx`), and `ProfileEditor` (`src/components/features/profile-editor.tsx`) with hairline dividers and mobile-friendly bottom sheets; redesigned `/experiences/[slug]` (`src/app/experiences/[slug]/page.tsx`) with edge-to-edge mobile cover photography and sticky mobile share/action bar.

## Phase 4 Participation Engine implementation

- **Database & Migration:** Added `ParticipationStatus` enum (`PENDING | CONFIRMED | REJECTED | WITHDRAWN | REMOVED`), `ExperienceParticipant` model (composite uniqueness on `[experienceId, userId]`, host/user/capacity indexes), and `SavedExperience` model (`[userId, experienceId]` PK) in `backend/prisma/schema.prisma` and additive migration `20261214000300_participation_engine`.
- **Backend Participation, Privacy & Profiles:** Implemented `backend/src/modules/participation/` (validation, service, controller, routes), `optionalActiveMember` in `src/modules/auth/member.ts`, and `GET /api/v1/users/:username` in `src/modules/users/` (public host profile omitting emails, auth IDs, suspended accounts, and un-onboarded accounts). Enforced row-level `FOR UPDATE` transactions across instant joining, host approval, and `maxCapacity` reductions; restricted exact `meetingPoint` and private coordinates to the host or `CONFIRMED` participants; added batched `confirmedCount`, `remainingSpots`, up to 3 `confirmedAvatars`, `isSaved`, and `myParticipationStatus` to discovery without N+1 queries.
- **Frontend Participation, Bookmarks & Profiles:** Added `/users/[username]` public host profile route; updated `auth-form.tsx` / `/auth/[mode]` for safe `?next=` redirects; updated `LiveExperienceCard` and `ExperienceBrowser` with real confirmed counts, avatar stacks, and optimistic bookmark toggling; built `ExperienceParticipationPanel` on `/experiences/[slug]` (handling instant join, request bottom sheet with intro note, pending/withdraw, confirmed + unlocked meeting point + leave confirmation, rejected/removed, full, cancelled, ended, host manage, and unauthenticated redirect); expanded `MemberMyActivities` into `Hosting` (with `HostParticipantsSheet` to approve/decline requests and remove confirmed participants), `Going`, `Requests`, and `Saved`.

## Phase 5 Communities & Local Clubs implementation

- **Database & Migration:** Added `CommunityVisibility`, `CommunityStatus`, `CommunityRole`, `CommunityMembershipStatus`, and `CommunityPostType` enums, `Community`, `CommunityMember`, `CommunityPost`, `CommunityPostMedia`, `CommunityPostLike`, and `CommunityPostComment` models, and optional `Experience.communityId` relation (`onDelete: Restrict`) in `backend/prisma/schema.prisma` and additive migration `20261214000400_communities_engine`.
- **Backend Communities, Privacy & Experience Integration:** Built `backend/src/modules/communities/` (`communities.validation.ts`, `communities.service.ts`, `community-feed.service.ts`, `communities.controller.ts`, `communities.routes.ts`) and wired it in `src/app.ts`. Added community avatar, cover, and post photo prefixes in `src/lib/storage.ts` and `processImage` in `src/lib/image.ts`. Implemented atomic owner creation, public/private joining, role hierarchy (`OWNER > MODERATOR > MEMBER`) with privilege escalation guards, chronological feeds (pinned announcements, text/photo posts, idempotent likes, comments), archive lockdown, and strict private-club isolation across community feeds, member lists, post photos, experiences, covers, bookmarks, participation, and `/api/v1/users/:username` (`publicCommunities`).
- **Frontend Communities & Navigation:** Updated `MemberShell` (`src/components/features/member-shell.tsx`) to keep 5 primary mobile bottom tabs (`Discover`, `Clubs`, `Host`, `Activities`, `Profile`) with a 1-tap `Nearby`/`Explore` switch inside `ExperienceBrowser` while keeping 6 desktop nav pills. Created `CommunityCard`, `MemberCommunities` (`/home/communities`), `CommunityCreateForm` (`/communities/new`), `CommunityDetailClient` + `CommunityFeed` (`/communities/[slug]`), and `AuthorizedMediaImage` / `PrivateExperienceFallback` for Bearer-authenticated private club media and private club experience pages. Extended `HostWizard`, `LiveExperienceCard`, `ExperienceDetailContent`, `MemberMyActivities`, and `/users/[username]` with community hosting and public club integration.

## Phase 6 Realtime & Messaging Engine implementation

- **Database & Migration:** Added `ConversationType` (`DIRECT | EXPERIENCE | COMMUNITY`), `DirectRequestStatus` (`PENDING | ACCEPTED | DECLINED`), and `MessageType` (`TEXT | IMAGE`) enums plus `Conversation`, `ConversationMember`, `Message`, `MessageAttachment`, and `UserBlock` models with context/size/MIME/self-block CHECK constraints and cursor/uniqueness indexes in `backend/prisma/schema.prisma` and additive migration `20261214000500_messaging_engine`.
- **Backend Messaging & Neon Realtime Service:** Installed `@neon/realtime` (`^0.2.3`) in both `backend/` and `frontend/`. Configured optional `NEON_REALTIME_URL` and `NEON_REALTIME_SECRET` in `backend/src/config/env.ts` and `backend/.env.example`, and implemented `src/lib/realtime.ts` (`sealConversationSignal`, `sealInboxSignal`). Built `backend/src/modules/messaging/` (`messaging.access.ts`, `messaging.validation.ts`, `messaging.service.ts`, `messaging.controller.ts`, `messaging.routes.ts`) and wired it in `src/app.ts` and `src/server.ts`. Added `buildMessageAttachmentKey` in `src/lib/storage.ts`, extended `GET /api/v1/users/:username` with caller-aware block flags, and wired live `Conversation.updatedAt` revocation touches across blocking, experience leave/removal, and community leave/removal.
- **Frontend Messaging UI, Realtime Client & Contextual Entry Points:** Built `src/lib/realtime/client.ts` (multiplexed `@neon/realtime/client` subscriptions, `QueryRefreshController` renewal, immediate `401`/`403`/`404` revocation handling, visibility-aware reconnection, and REST polling fallback), `src/types/messaging.ts`, and `src/services/messaging.ts`. Created `(member)` routes `/messages` and `/messages/[id]` backed by `MessagingWorkspace`, `MessagingInbox`, `MessagingThread`, and `ConversationAvatar` (responsive split-pane on desktop, full-viewport mobile thread without bottom nav, cursor pagination, replies, 15-minute edits, soft-delete tombstones, `sharp`-sanitized attachment staging + Bearer lightbox, monotonic read receipts, mute/archive, and block confirmation). Wired `MemberShell` unread badge sync, `PublicProfileActions` on `/users/[username]`, group chat buttons in `ExperienceParticipationPanel` and `MemberMyActivities`, club chat button in `CommunityDetailClient`, and blocked-accounts management in `MemberProfile`.

## Phase 7 Unified Notifications Engine implementation

- **Database & Migration:** Added `NotificationCategory`, `NotificationType`, `NotificationOutboxStatus`, `ScheduledReminderType`, and `ScheduledReminderStatus` enums plus `Notification`, `NotificationPreference`, `NotificationEvent`, `ScheduledReminder`, and `PushSubscription` models in `backend/prisma/schema.prisma` and additive migration `20261215000100_notifications_engine`.
- **Notifications Engine, Outbox Workers & Optional Web Push:** Built `backend/src/modules/notifications/` (`notifications.validation.ts`, `notifications.events.ts`, `notifications.push.ts`, `notifications.processor.ts`, `notifications.worker.ts`, `notifications.service.ts`, `notifications.controller.ts`, `notifications.routes.ts`) and wired it into `src/app.ts` and `src/server.ts`. Implemented `FOR UPDATE SKIP LOCKED` lease-based outbox and reminder workers with exponential backoff (max 5 attempts), 90-day read retention cleanup, `24h`/`1h` scheduled experience reminders (rescheduled on time change, invalidated on cancellation, skipped if started), high-frequency grouping (likes, comments, conversation messages synced with `markConversationRead`), batched read-time permission/block masking, `sealNotificationSignal` in `src/lib/realtime.ts`, and optional VAPID Web Push (`web-push`) with SSRF endpoint host allowlisting.
- **Domain Integrations:** Integrated transactional outbox and reminder helpers into `users.service.ts`, `experiences.service.ts`, `participation.service.ts`, `communities.service.ts`, `community-feed.service.ts`, and `messaging.service.ts`.
- **Frontend Notification Centre, Preferences & Service Worker:** Built `src/types/notifications.ts`, `src/services/notifications.ts`, `src/lib/push/client.ts`, `public/sw.js`, `NotificationsCentre` (`/notifications`), `NotificationPreferencesView` (`/notifications/settings`), desktop header notification popover and mobile bell badge in `MemberShell`, and preferences link in `MemberProfile`.

## Phase 8 Trust, Safety & Administration implementation

- **Database & Migration:** Extended `Role` (`MODERATOR`, `SUPER_ADMIN`) and `NotificationType` (`ACCOUNT_RESTRICTED`, `ACCOUNT_REACTIVATED`, `CONTENT_MODERATED`, `APPEAL_UPDATED`), added `Location.isActive`, added `ContentModerationStatus` visibility + moderation metadata across `Experience`, `Community`, `CommunityPost`, `CommunityPostComment`, and `Message`, and added `Report`, `ModerationAction`, `AccountRestriction`, `ModerationAppeal`, and `AdminAuditLog` models (plus partial unique open-report and open-appeal indexes) in `backend/prisma/schema.prisma` and additive migration `20261215000200_trust_safety_admin`.
- **Backend RBAC, Bootstrap & Trust/Safety Modules:** Added `requirePlatformRole`, `assertCanActOnUser`, and `recordAdminAuditLog` in `src/modules/auth/admin.ts` plus `requireAuthenticatedUser` in `src/modules/auth/member.ts`. Implemented manual CLI bootstrap `npm run admin:bootstrap -- --username <username>` in `src/scripts/admin-bootstrap.ts`. Built `src/modules/reports/`, `src/modules/moderation/`, and `src/modules/admin/`, wired them into `src/app.ts`, and integrated active restriction enforcement, `HIDDEN` content isolation, message tombstones, and inactive location rejection across `users`, `experiences`, `participation`, `communities`, `messaging`, and `notifications`.
- **Consumer Safety UI & Protected Admin Console:** Added `ReportSheet` (`src/components/features/report-sheet.tsx`), `/guidelines` (`src/app/guidelines/page.tsx`), `/safety` (`SafetyPortal`), and suspended-account appeal routing in `MemberPage`, integrated reporting into public user profiles, experience details, communities, club posts/comments, and messaging threads. Built the protected operational `/admin` console (`/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/reports`, `/admin/reports/[id]`, `/admin/experiences`, `/admin/communities`, `/admin/moderation`, `/admin/appeals`, `/admin/categories`, `/admin/locations`, `/admin/audit-logs`, `/admin/settings`) with a staff-only `Admin Console` entry point in `MemberShell`.

## Deployment and validation

- **Backend:** Verified `npm run db:validate`, `npm run lint` (`--max-warnings=0`), `npm run type-check`, `npm test` (12/12 passing tests across `backend/tests/*.test.ts` using isolated PGlite + mocked storage/push/realtime + EdDSA JWTs, including `tests/admin-safety.test.ts` alongside Phases 1-7 tests), and `npm run build`.
- **Frontend:** Verified `npm run lint` (`--max-warnings=0`), `npm run type-check` (`next typegen && tsc --noEmit`), and `npm run build` cleanly across all routes including `/guidelines`, `/safety`, and all `/admin/*` pages.
- **Manual steps / Pending live verification:**
  1. From `backend/`, apply pending migrations (`npm run db:migrate:deploy`), regenerate Prisma (`npm run db:generate`), and run `npm run admin:bootstrap -- --username <existing-onboarded-username>` once against the target Neon database.
  2. Live end-to-end verification in a connected browser/environment of Phase 6 messaging & Neon Realtime (`wss://`), Phase 7 live notification workers/reminders/Web Push, and Phase 8 live administrative flows against Neon remains pending for Phase 9.

## Phase 9A — Repository and Ponytail audit

- Recorded the full-tree baseline and preserved the existing uncommitted Phase 8 work, including the pending migration and new routes.
- Reviewed source and route inventories, package manifests, migration/schema constraints, tests, public assets, authentication, provider integrations, and the absence of existing GitHub workflows.
- Files changed: PONYTAIL_AUDIT.md, PRODUCTION_AUDIT.md, PROGRESS.md.
- Confirmed historical exposure and the staff-assurance launch gate. No live credentials were displayed, rotated, or written. Confirmed worker, privilege-concurrency, cache, realtime scope, and configuration defects are tracked in the production audit.
- Validation: Git history and direct imports checked. npm advisory queries require network access. No live tests performed.
- Remaining: safe simplifications and implementation of the documented fixes. Exact next checkpoint: 9B.

## Phase 9B — Simplification and cleanup

- Removed two unused font packages and the S3 presigner, an unused notification type list and a push endpoint helper. Shared API media URL resolution and bearer parsing.
- Files changed: package manifests and lockfiles, frontend API/media routes and push client, backend Neon verifier and notification validation.
- Validation: traced all assets to their landing imports. Initial advisory scan found zero frontend reports and flagged the backend Prisma CLI dependency chain for Effect.
- Remaining: implementation and regression verification. Exact next checkpoint: 9C.

## Phase 9C — Security and reliability hardening

- Fenced notification event and reminder claims, made durable notification completion atomic, and isolated Web Push after commit. Added a grouping lock, sanitized worker errors and removed expired report snapshots through the existing retention worker.
- Serialized staff account mutations and bootstrap, guarded full suspension and demotion of the final active SUPER_ADMIN, and checked staff account changes in their transaction. Explicitly skipped provider MFA enrollment because managed Neon Auth does not expose verified two-factor assurance.
- Enforced Bearer-mediated private club images, current-access realtime SQL, Authorization variance and no-store for API responses. Tightened safe return paths, production environment validation, proxy configuration, timeouts and readiness.
- Files changed: backend auth, admin, moderation, notifications, community media, Realtime, HTTP/startup and configuration modules. Frontend proxy, Next config, auth return handling, club components and authorized media rendering.
- Validation: the first post-change isolated backend regression run passed 12/12. Provider delivery and Neon concurrency remain unverified.
- Remaining: browser compatibility and final regression coverage. Exact next checkpoint: 9D.

## Phase 9D — Performance and product refinement

- Used targeted refinement with existing Tailwind tokens and photography. Kept design variance at 6, motion intensity at 3 and visual density at 4. Compacted public mobile navigation, fixed section links on secondary pages, added a skip link and focus return, and raised the mobile theme button target.
- Kept one service worker with offline navigation fallback and no application response cache. Added branded PNG icons, manifest, public canonicals, WebSite JSON-LD, robots directives and a bounded public catalogue sitemap.
- Reviewed list pagination, relation selection, pool timeouts and index patterns. No production query plans or performance claims. Removed Realtime initial-snapshot suppression to close a missed-update gap.
- Files changed: public navigation, theme control, root and public page metadata, manifest, icons, robots, sitemap, service worker and browser realtime client.
- Validation: checked route visibility inputs and image references. Browser widths and both themes scheduled for 9E. Provider-backed member/admin visual review remains open.
- Remaining: browser and API regression coverage, CI and live verification plan. Exact next checkpoint: 9E.

## Phase 9E. Regression tests, CI and provider probes

- Added private image revocation, cache-policy, readiness and push failure regression assertions. Added Playwright public checks at six widths and both themes, keyboard checks, signed-out guard checks, offline coverage and opt-in staging sign-in smokes.
- Added separate Node 24 frontend and backend CI jobs. They validate builds and tests without live configuration, deployments or migrations.
- Files changed include .github/workflows/ci.yml, backend tests, frontend Playwright configuration and browser tests, and E2E_TEST_PLAN.md.
- Read-only Neon checks passed for PostgreSQL and Phase 8 table presence, Auth JWKS, authenticated storage HEAD and initial WSS snapshots for three synthetic query scopes.
- Credentials comparison confirmed the current database password and frontend cookie secret both match their historical values. No credential values were shown and no rotation was performed.
- Remaining work includes authenticated staging flows, WSS changes, renewal and revocation, worker restart and actual uploads. Exact next checkpoint 9F.

## Phase 9F. Production readiness and launch assessment

- Published the deployment runbook, final production audit, release gates and operational handoff. Recorded identical before/after source measurement rules and checked the final tree for remaining simplifications.
- Files changed include DEPLOYMENT.md, LAUNCH_CHECKLIST.md, PRODUCTION_AUDIT.md, PONYTAIL_AUDIT.md, README, project agent guidance and security, architecture, API and database references.
- Backend passed Prisma validation, zero-warning lint, type-check, 12 isolated tests and the production build. The tests exercised 200 liveness, 200 readiness and 503 readiness. PGlite/pg emitted a concurrent client-query deprecation warning.
- Frontend passed zero-warning lint, type-check, 3 unit tests, the production build, and 15 headless Edge checks. Captured landing screenshots at 360, 390, 430, 768, 1024 and 1440 px in light and dark and visually reviewed representative mobile, tablet and desktop captures. Authenticated and administrative pages remain unverified in a browser.
- Final npm audits reported zero advisories for either app. Lockfile dry runs passed and the frontend installer reported a pre-existing Neon Auth peer-resolution warning. Git whitespace check passed. The GitHub workflow has not run remotely in this phase.
- No new Phase 9 migration. Phase 8 schema presence was confirmed with a live read-only probe. No migrations, deployments, records, objects or actual environment values were changed.
- Public launch NO-GO. Confirmed historical credential reuse, missing staff session assurance, unverified authenticated workflows and operational/privacy gates remain open.
- Exact next checkpoint is Phase 10 launch-gate closure, starting with credential rotation and verified privileged session assurance before authenticated staging and recovery rehearsals.
