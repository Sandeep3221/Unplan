# Security

## Session and API Boundaries

Next.js proxies the official Neon managed Better Auth SDK through `/api/auth/[...path]`. The provider owns password storage, Google OAuth, email verification, and recovery. Browser sessions use provider-managed cookies. Protected routes run through the SDK proxy and server-side session checks (`src/app/(member)/layout.tsx`). Client requests retrieve short-lived JWTs on demand via `authClient.token()` and send them to Express as bearer tokens.

Express retrieves branch signing keys from `<NEON_AUTH_BASE_URL>/.well-known/jwks.json`, accepts `EdDSA` JWTs, requires `exp` and `sub`, and verifies `issuer` and `audience`. Only verified-email active accounts can synchronize a profile, and completed onboarding is enforced before creating or managing experiences.

## Experience & Participation Privacy

- **Draft isolation:** Unpublished drafts return `404` on all public endpoints (`/api/v1/experiences`, `/api/v1/experiences/:slug`, `/api/v1/experiences/:id/cover`) and can only be read through authenticated owner endpoints (`/api/v1/account/experiences/:id` and `/api/v1/account/experiences/:id/cover`).
- **Private host & meeting fields:** Public discovery, detail, and profile payloads never include host `email`, `neonIdentityId`, `meetingPoint`, private `latitude`/`longitude` coordinates, or participant introduction messages.
- **Meeting-point authorization:** Exact `meetingPoint` and `latitude`/`longitude` are exposed only to the experience host or authenticated users with `CONFIRMED` participation on `/api/v1/experiences/:id/participation`, `/api/v1/experiences/:id/join` (when immediately confirmed), and `/api/v1/account/participations`. `PENDING`, `REJECTED`, `WITHDRAWN`, and `REMOVED` users never receive private meeting information, and SSR metadata excludes it completely.
- **Public host profile filtering:** `GET /api/v1/users/:username` returns `404` for suspended or un-onboarded accounts and omits private account fields (`email`, `neonIdentityId`, status), private community memberships, and private community experiences. When requested with Bearer auth, it includes caller-specific `isSelf`, `isBlockedByMe`, and `hasBlockedMe` flags.
- **Community RBAC & private club isolation:**
  - Server-side guards enforce strict `OWNER > MODERATOR > MEMBER` hierarchy: only `OWNER` can edit club settings, upload/remove club avatar/cover, archive the club, promote/demote `MODERATOR`/`MEMBER`, or remove a `MODERATOR`; `MODERATOR` can approve/reject `PENDING` requests, publish/pin announcements, delete ordinary member posts/comments, and remove ordinary `MEMBER`s (never `OWNER`); `OWNER` cannot leave without resolving ownership.
  - For `PRIVATE` communities, non-members and `PENDING`/`LEFT`/`REJECTED`/`REMOVED` users receive only a minimal discovery preview (`guidelines: null`, `owner: null`, `isPreviewOnly: true`) and are blocked (`403 COMMUNITY_MEMBERSHIP_REQUIRED`) from posts, post photos (`/posts/:postId/media`), comments, and member lists.
  - `PRIVATE` community experiences are hidden (`404` or `403` and omitted from public feeds and host profiles) from anyone who is not an `ACTIVE` member of that community across discovery, slug details, cover streaming, joining, and bookmarking.

## Messaging & Realtime Authorization

- **Dynamic membership & block enforcement:** Every conversation read, write, attachment fetch, and Neon Realtime capability request re-evaluates live authorization (`evaluateConversationAccess`):
  - `DIRECT` threads require `ConversationMember` membership and zero active `UserBlock` records in either direction (`403 USER_BLOCKED`). Initiators of `PENDING` requests may send at most one 500-char intro note until accepted; `DECLINED` requests prevent repeat initiator requests.
  - `EXPERIENCE` group chats require host ownership or `CONFIRMED` participation (plus `ACTIVE` community membership if the experience belongs to a `PRIVATE` club), and lock read-only (`409 CONVERSATION_READ_ONLY`) when cancelled or more than 7 days after `endsAt`.
  - `COMMUNITY` chat rooms require `ACTIVE` community membership and lock read-only when `ARCHIVED`.
- **Sealed Realtime capabilities & revocation:** `NEON_REALTIME_SECRET` stays strictly in `backend/.env`. Express mints short-lived (~60s) parameterized `SealedLiveQuery` capabilities via `@neon/realtime/server` containing only lightweight synchronization signals (`lastMessageSeq`, `updatedAt`, `lastReadSeq`). Capabilities expire rapidly and require re-authorization via Express to renew; removed or blocked users fail renewal (`403`) and live lifecycle transitions touch `Conversation.updatedAt` so active clients immediately detect revocation and close subscriptions.
- **Private message attachments:** Attachment images are sanitized with `sharp` (EXIF/GPS stripped), stored in the private Neon Object Storage bucket, and served exclusively via Bearer-authenticated `GET /api/v1/messages/:messageId/attachments/:attachmentId` (`AuthorizedMediaImage` in the browser, never tokens in URLs).

## Notifications & Optional Web Push Security

- **Recipient isolation & privacy masking:** Every notification read, mark-read, preference, and push-subscription endpoint derives `recipientId` strictly from the verified JWT (`res.locals.userId`). On retrieval, `listMyNotifications` batch-verifies current membership, participation, and `UserBlock` status; if access to a private club, private experience, or blocked conversation was lost, protected names/titles and `targetHref` are masked with safe generic copy. Notifications never persist `meetingPoint`, message body text, emails, or auth IDs.
- **Notification Realtime signals:** `sealNotificationSignal` exposes only `(id, readAt, updatedAt)` filtered by `recipientId = $1`, requiring Bearer REST calls to read notification text.
- **VAPID & SSRF protections:** `VAPID_PRIVATE_KEY` stays strictly in `backend/.env` and is never returned to clients or logged. `POST /api/v1/account/push-subscriptions` rejects non-HTTPS, IP literals, localhost, custom ports, and non-allowlisted push-service hostnames (`400 INVALID_PUSH_ENDPOINT` / `UNSUPPORTED_PUSH_PROVIDER`). Push payloads carry minimal non-sensitive alerts for device lock screens and automatically prune expired `404`/`410` subscriptions.

## Neon Object Storage & Upload Controls

- The Neon Object Storage bucket (`STORAGE_BUCKET=uploads`) remains **private**. Storage credentials (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`) live solely in `backend/.env` and are never exposed to the browser or stored in PostgreSQL.
- Temporary signed URLs are never persisted in the database; Express mediates cover retrieval after enforcing draft vs published authorization.
- Uploads are restricted to `multipart/form-data` field `cover` <= 5 MB, rate-limited per user, decoded with `sharp` (rejecting non-image bytes, corrupted payloads, and oversized dimensions > 6000px or > 25MP), and re-encoded to strip EXIF, GPS, and XMP metadata.
- Helmet sets `Cross-Origin-Resource-Policy: cross-origin` so the frontend origin can render public cover images served from the Express origin while keeping `Cache-Control: private, no-store` on authenticated responses.

## Neon Branch Configuration

1. Configure `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (frontend), and `DATABASE_URL` (backend) from your Neon branch.
2. Enable email sign-up/sign-in, **Verify at Sign-up** with **Verification code**, and Email OTP.
3. Configure trusted frontend origins in Neon Auth and matching `CORS_ORIGINS` in `backend/.env`.
4. Set `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and `STORAGE_BUCKET=uploads` in `backend/.env` for Neon Object Storage.
