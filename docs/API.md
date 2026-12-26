# API

The local API base is `http://localhost:4000/api/v1`. JSON responses follow `{"success": true, "data": ...}` on success and `{"success": false, "error": {"code": "...", "message": "..."}}` on failure. Express attaches an `X-Request-Id` header for log correlation.

## Health Probes

| Method and path | Result |
| --- | --- |
| `GET /api/v1/health` | 200 with `{"success":true,"data":{"status":"ok"}}` when the API is serving requests. |
| `GET /api/v1/ready` | 200 with `{"success":true,"data":{"status":"ready","database":"up"}}` or 503 `DATABASE_UNAVAILABLE`. |

## Account Endpoints

All `/api/v1/account/*` endpoints require `Authorization: Bearer <Neon JWT>`, a verified email, and an active account (`Cache-Control: private, no-store`).

| Endpoint | Request and result |
| --- | --- |
| `POST /api/v1/account/sync` | Synchronize the Neon identity and return the user's profile. |
| `GET /api/v1/account/me` | Read the caller's profile. |
| `GET /api/v1/account/locations` | List supported towns sorted by name. |
| `GET /api/v1/account/interests` | List member interests sorted by name. |
| `GET /api/v1/account/username?username=...` | Return `{available: boolean}` for username availability. |
| `PUT /api/v1/account/onboarding` | Save `displayName`, `username`, `locationId`, and `interestIds` atomically and complete onboarding. |
| `PUT /api/v1/account/avatar` | Upload or replace the profile photo via `multipart/form-data` field `image` (JPEG/PNG/WebP, max 5 MB). Crops to a 320px WebP, strips metadata, removes the previous upload and returns the profile. |
| `DELETE /api/v1/account/avatar` | Remove the profile photo and its stored object. Returns the profile. |
| `PATCH /api/v1/account/me` | Update profile fields (`bio` max 300, HTTPS `profileImageUrl`, etc.). |
| `GET /api/v1/account/experiences` | List experiences hosted by the caller. Optional `lifecycle` filter (`all`, `draft`, `upcoming`, `ongoing`, `past`, `cancelled`). Includes private `meetingPoint`, coordinates, and `confirmedCount`. |
| `GET /api/v1/account/experiences/:id` | Read host owner-detail and draft preview for an owned experience (`403 FORBIDDEN` for non-owners). |
| `GET /api/v1/account/experiences/:id/cover` | Retrieve cover image bytes for any owned experience (including unpublished drafts). |
| `GET /api/v1/account/participations` | List the caller's participations (`view=going \| requests \| all`, paginated). Includes `privateDetails` (`meetingPoint`, coordinates) only for `CONFIRMED` entries. |
| `GET /api/v1/account/saved-experiences` | List experiences bookmarked by the caller (paginated, ordered by `savedAt` desc). |

## Public Catalog, Profiles & Experience Discovery

| Endpoint | Request and result |
| --- | --- |
| `GET /api/v1/categories` | List active experience categories ordered by `displayOrder`, `name`. Browsers can reuse it for 60 seconds. |
| `GET /api/v1/locations` | List supported towns sorted by name. Browsers can reuse it for 60 seconds. |
| `GET /api/v1/avatars/:userId/:file` | Profile photo bytes while an active account still uses that photo, otherwise `404`. |
| `GET /api/v1/users/:username` | Public host profile (`displayName`, `username`, `profileImageUrl`, `bio`, `location`, `interests`, and active upcoming `hostedExperiences`). Returns `404` for unknown, suspended, or un-onboarded accounts; omits `email` and auth IDs. |
| `GET /api/v1/experiences` | Paginated published experiences. Filters: `locationId`, `categoryId`, `category` (slug), `type`, `q`, `timeframe` (`upcoming \| today \| week \| month \| all`), `from`/`to`, `sort` (`upcoming \| newest`), `page`, `limit` (1-24). Includes `confirmedCount`, `remainingSpots`, and up to 3 `confirmedAvatars`. With optional bearer auth, also includes batched `isSaved`, `myParticipationStatus`, and `isHost`. Excludes `DRAFT`, `CANCELLED`, and ended experiences unless `timeframe=all`. |
| `GET /api/v1/experiences/:slug` | Public details for a `PUBLISHED` or `CANCELLED` experience (`404` for drafts) including `confirmedCount`, `remainingSpots`, and up to 3 `confirmedAvatars`. Omits `meetingPoint`, coordinates, and host `email`. |
| `GET /api/v1/experiences/:id/cover` | Stream public cover image for a `PUBLISHED` experience. `size=card` returns an 800px WebP copy, or the full cover when no copy exists. API responses include a `v` parameter that identifies the stored image (also on community images). (`404` for drafts/missing covers, `503 STORAGE_UNAVAILABLE` if storage is unconfigured). |

## Host Experience Management

All mutation endpoints below require `Authorization: Bearer <Neon JWT>`, verified email, active account, completed onboarding (`403 ONBOARDING_REQUIRED`), and host ownership (`403 FORBIDDEN`). Rate-limited (`429 RATE_LIMITED`).

| Endpoint | Request and result |
| --- | --- |
| `POST /api/v1/experiences` | Create a `DRAFT` experience (`201`). Incomplete details are permitted while drafting. |
| `PATCH /api/v1/experiences/:id` | Update a `DRAFT` or `PUBLISHED` experience (`409 EXPERIENCE_CANCELLED` if cancelled; `409 CAPACITY_BELOW_CONFIRMED` if reducing `maxCapacity` below current confirmed participants). |
| `POST /api/v1/experiences/:id/publish` | Atomically transition `DRAFT` -> `PUBLISHED`. Requires complete valid fields and a future `startsAt` (`400 INCOMPLETE_EXPERIENCE` / `START_TIME_IN_PAST`, `409 CANNOT_REPUBLISH_CANCELLED`). |
| `POST /api/v1/experiences/:id/cancel` | Atomically transition `PUBLISHED` -> `CANCELLED` (`409 CANNOT_CANCEL_DRAFT`). Cancelled experiences cannot be republished and lock out new joins/approvals. |
| `DELETE /api/v1/experiences/:id` | Permanently delete an unpublished `DRAFT` and remove any associated cover object from storage (`409 CANNOT_DELETE_NON_DRAFT` for published/cancelled). |
| `PUT /api/v1/experiences/:id/cover` | Upload or replace the cover image via `multipart/form-data` field `cover` (JPEG/PNG/WebP, max 5 MB). Validates image bytes/dimensions, strips EXIF/GPS metadata, uploads new object before DB commit, cleans up previous cover after DB commit, and compensates on DB failure. |
| `DELETE /api/v1/experiences/:id/cover` | Remove the cover image from `ExperienceMedia` and delete its object from Neon Object Storage. |

## Participation & Saved Experiences

All endpoints below require `Authorization: Bearer <Neon JWT>`, verified email, active account, and completed onboarding (`403 ONBOARDING_REQUIRED`) for mutations.

| Endpoint | Request and result |
| --- | --- |
| `GET /api/v1/experiences/:id/participation` | Read caller's `isHost`, `isSaved`, `participation`, capacity counts, and `privateDetails` (populated only when host or `CONFIRMED`). |
| `POST /api/v1/experiences/:id/join` | Join (`INSTANT` -> `CONFIRMED`) or request (`APPROVAL_REQUIRED` -> `PENDING`, optional `message` max 300 chars). Enforces `FOR UPDATE` row lock, rejects hosts (`409`), duplicates (`409`), full capacity (`409 EXPERIENCE_FULL`), and `REJECTED`/`REMOVED` users (`403`); allows `WITHDRAWN` users to rejoin. |
| `POST /api/v1/experiences/:id/leave` | Withdraw a `PENDING` request or leave `CONFIRMED` participation -> `WITHDRAWN` before `startsAt`. |
| `POST /api/v1/experiences/:id/save` | Idempotently bookmark an eligible published experience (`404` for drafts, `409` if cancelled). |
| `DELETE /api/v1/experiences/:id/save` | Remove a bookmark idempotently. |
| `GET /api/v1/experiences/:id/participants` | Host-only participant list (optional `status` filter, paginated) including participant public summaries and request `message`s. |
| `POST /api/v1/experiences/:id/participants/:participantId/approve` | Host-only atomic `PENDING` -> `CONFIRMED` with `FOR UPDATE` capacity check (`409 EXPERIENCE_FULL` when full). |
| `POST /api/v1/experiences/:id/participants/:participantId/reject` | Host-only `PENDING` -> `REJECTED`. |
| `POST /api/v1/experiences/:id/participants/:participantId/remove` | Host-only `CONFIRMED` -> `REMOVED` before `startsAt`. |

## Communities & Local Clubs

| Endpoint | Request and result |
| --- | --- |
| `GET /api/v1/communities` | Paginated `ACTIVE` communities filtered by `locationId`, `category`, `visibility`, `q`, and `sort` (`members \| newest`). Uses optional auth to include caller `myRole` and `myMembershipStatus`. |
| `GET /api/v1/account/communities` | Caller's owned, moderated, joined, or pending communities (`filter=all \| owned \| moderating \| joined \| pending`). |
| `GET /api/v1/communities/:slug` | Public details, or limited discovery preview (`isPreviewOnly: true`) for `PRIVATE` communities when the caller is not an `ACTIVE` member. |
| `POST /api/v1/communities` | Create a community and initial `OWNER` membership atomically (`201`). Requires onboarding. |
| `PATCH /api/v1/communities/:id` | Owner-only settings update (`name`, `description`, `guidelines`, `categoryId`, `locationId`, `visibility`). Blocked if `ARCHIVED`. |
| `POST /api/v1/communities/:id/archive` | Owner-only transition `ACTIVE` -> `ARCHIVED` (blocks new posts, joins, and club experience hosting while preserving history). |
| `PUT/DELETE /api/v1/communities/:id/avatar` & `.../cover` | Owner-only image upload/replacement (`image` multipart field, max 5 MB, sanitized with `sharp`) or removal; `GET` streams bytes from Neon Object Storage. |
| `POST /api/v1/communities/:id/join` & `.../leave` | Instant `ACTIVE` join for `PUBLIC`, `PENDING` request for `PRIVATE` (`REJECTED`/`REMOVED` blocked with `403`). `OWNER` cannot leave (`409`). |
| `GET /api/v1/communities/:id/members` | Active members (requires `ACTIVE` membership for `PRIVATE` clubs) or `PENDING` requests (Owner/Moderator only). |
| `POST /api/v1/communities/:id/members/:memberId/approve\|reject\|remove` | Moderator/Owner request decisions and member removal (moderators cannot remove owner or other moderators). |
| `PATCH /api/v1/communities/:id/members/:memberId/role` | Owner-only promotion/demotion (`MODERATOR \| MEMBER`). |
| `GET/POST/PATCH/DELETE /api/v1/communities/:id/posts` | Chronological club feed (`DISCUSSION` or Owner/Mod `ANNOUNCEMENT` + `isPinned`). Strict `ACTIVE` membership check for `PRIVATE` clubs; moderators cannot delete owner posts. |
| `PUT/GET /api/v1/communities/:id/posts/:postId/media` | Post author photo upload (<= 5 MB, stripped metadata) and privacy-enforced retrieval (`403` for non-members on `PRIVATE` clubs). |
| `POST/DELETE /api/v1/communities/:id/posts/:postId/like` | Idempotent `ACTIVE` member like toggle using `[postId, userId]` composite PK. |
| `GET/POST/DELETE /api/v1/communities/:id/posts/:postId/comments` | Paginated plain-text comments (max 500 chars) with author/moderator deletion rules. |

## Realtime & Messaging Engine

All messaging, blocking, and realtime endpoints require `Authorization: Bearer <Neon JWT>`, verified email, active account, completed onboarding (`403 ONBOARDING_REQUIRED`), and `Cache-Control: private, no-store`.

| Endpoint | Request and result |
| --- | --- |
| `GET /api/v1/account/conversations` | List accessible conversations for the caller (`filter=all \| direct \| experiences \| communities \| requests \| archived`, `q`, `page`, `limit`). Excludes blocked direct pairs and revoked memberships; returns `unreadCount`, `latestMessage`, and `pendingRequestCount`. |
| `GET /api/v1/account/conversations/unread-count` | Return `{ unreadConversations, unreadMessages, pendingRequests }` excluding archived and declined conversations. |
| `GET /api/v1/account/realtime/inbox` | Return Neon Realtime descriptor (`{ enabled, url, sealedQuery }`) for the caller's inbox signal (`enabled: false` when Realtime is unconfigured). |
| `POST /api/v1/conversations/direct` | Create or open a `DIRECT` conversation by `recipientUsername` or `recipientId` with optional `initialMessage` (max 500 chars). Rejects self-DM (`400`), blocks (`403 USER_BLOCKED`), and re-requests after decline (`403 REQUEST_DECLINED`). |
| `POST /api/v1/experiences/:id/conversation` | Ensure and open the `EXPERIENCE` group chat (host or `CONFIRMED` participants only, plus `ACTIVE` club membership for `PRIVATE` clubs). |
| `POST /api/v1/communities/:id/conversation` | Ensure and open the `COMMUNITY` chat room (`ACTIVE` club members only). |
| `GET /api/v1/conversations/:id` | Read authorized conversation metadata (`canWrite`, `readOnlyReason`, `myLastReadSeq`, `otherMemberLastReadSeq` for DMs, `muted`, `archived`). |
| `POST /api/v1/conversations/:id/accept\|decline` | Recipient-only decision on a `PENDING` direct message request. |
| `GET /api/v1/conversations/:id/messages` | Cursor-paginated messages (`beforeSeq`, `afterSeq`, `limit` 1-50) ordered chronologically, including attachment metadata and reply previews. |
| `POST /api/v1/conversations/:id/messages` | Idempotent message send (`clientMutationId`, optional `content`, `replyToMessageId` within same conversation, up to 4 staged `attachmentIds`). Returns `201` on create or `200` on idempotent retry. |
| `PATCH /api/v1/conversations/:id/messages/:messageId` | Sender-only edit within 15 minutes of creation (blocked on deleted/read-only threads). |
| `DELETE /api/v1/conversations/:id/messages/:messageId` | Sender-only soft-delete tombstone (`deletedAt` set, content cleared, attachments deleted from storage). |
| `POST /api/v1/conversations/:id/attachments` | Stage an image attachment (`multipart/form-data` field `image`, <= 5 MB, sanitized via `sharp`) in Neon Object Storage (`201`). |
| `GET /api/v1/messages/:messageId/attachments/:attachmentId` | Authorized attachment byte retrieval (`403` for non-members/blocked/revoked users, `404` if soft-deleted). |
| `POST /api/v1/conversations/:id/read` | Monotonically advance `lastReadSeq` up to `lastMessageSeq`. |
| `PATCH /api/v1/conversations/:id/preferences` | Update caller's `muted` and/or `archived` preferences. |
| `GET /api/v1/conversations/:id/realtime` | Return authorized Neon Realtime descriptor for the conversation signal (`403` if access was revoked or blocked). |
| `POST/DELETE /api/v1/users/:id/block` & `GET /api/v1/account/blocked-users` | Block/unblock another member by ID or username and list blocked accounts. |

## Unified Notifications & Web Push

All notification, preference, realtime, and push-subscription endpoints require `Authorization: Bearer <Neon JWT>`, verified email, active account, completed onboarding (`403 ONBOARDING_REQUIRED`), and `Cache-Control: private, no-store`.

| Endpoint | Request and result |
| --- | --- |
| `GET /api/v1/account/notifications` | Cursor-paginated notifications (`filter=all \| unread`, optional `category`, `beforeCursor`, `limit` 1-30) with batched live access verification and privacy masking for revoked private resources or blocked actors. |
| `GET /api/v1/account/notifications/unread-count` | Return `{ unreadCount }` for unread in-app notifications. |
| `PATCH /api/v1/account/notifications/:id/read` | Recipient-only idempotent mark-as-read (`404` if not owned by caller). |
| `PATCH /api/v1/account/notifications/read-all` | Mark all unread notifications at or before server-validated `before` cutoff as read (never marks concurrent newer arrivals). |
| `DELETE /api/v1/account/notifications/:id` | Recipient-only delete (`404` if not owned by caller). |
| `GET /api/v1/account/notification-preferences` | Return `{ pushConfigured, vapidPublicKey, categories, subscriptions }` (non-secret device labels/IDs only; defaults all categories to enabled). |
| `PATCH /api/v1/account/notification-preferences` | Update `inAppEnabled` and `pushEnabled` per category (`ACCOUNT` essential notifications remain enabled in-app). |
| `GET /api/v1/account/realtime/notifications` | Return Neon Realtime descriptor for the caller's notification signal (`enabled: false` when Realtime is unconfigured). |
| `POST /api/v1/account/push-subscriptions` | Register or update a browser Web Push subscription (`endpoint`, `keys.p256dh`, `keys.auth`, optional `deviceLabel`), enforcing HTTPS allowlisted push-service hostnames to prevent SSRF (`201`). |
| `DELETE /api/v1/account/push-subscriptions/:id` | Recipient-only removal of a registered device push subscription. |

## Trust, Safety, Reporting & Appeals

Member reporting requires an active, onboarded account. Account restrictions and appeal endpoints (`GET /api/v1/account/restrictions`, `GET /api/v1/account/appeals`, `POST /api/v1/account/appeals`, `POST /api/v1/account/appeals/:id/info`) intentionally allow authenticated `SUSPENDED` users via `requireAuthenticatedUser`.

| Endpoint | Request and result |
| --- | --- |
| `POST /api/v1/reports` | Submit a report (`targetType`, `targetId`, `reason`, optional `explanation`), verifying resource access, capturing bounded evidence, and blocking duplicate active reports (`409`). |
| `GET /api/v1/account/reports` | Paginated history of reports filed by the authenticated member (omits internal staff notes and snapshots). |
| `GET /api/v1/account/restrictions` | View current account status, active/past restrictions, and moderation decisions eligible for appeal. |
| `GET /api/v1/account/appeals` | List appeals filed by the authenticated user. |
| `POST /api/v1/account/appeals` | Submit an appeal for an eligible moderation action (`409 DUPLICATE_APPEAL` if already open). |
| `POST /api/v1/account/appeals/:id/info` | Provide follow-up details when staff set appeal status to `INFO_REQUESTED`. |

## Platform Administration (`/api/v1/admin/*`)

All `/api/v1/admin/*` routes enforce `requirePlatformRole` using current database-backed roles (`MODERATOR < ADMIN < SUPER_ADMIN`), active status checks, rate limiting, and `Cache-Control: private, no-store`.

| Endpoint | Required role | Result |
| --- | --- | --- |
| `GET /api/v1/admin/reports`, `GET /api/v1/admin/reports/:id`, `POST /api/v1/admin/reports/:id/assign`, `POST /api/v1/admin/reports/:id/resolve` | `MODERATOR` | Triage reports, inspect report evidence (appends `REPORT_EVIDENCE_ACCESSED` audit entry), assign, and atomically resolve/dismiss with optional content hiding or temporary restrictions (`FULL_SUSPENSION` / indefinite restrictions require `ADMIN`). |
| `GET /api/v1/admin/experiences`, `GET /api/v1/admin/communities`, `GET /api/v1/admin/moderation/actions`, `POST /api/v1/admin/moderation/actions` | `MODERATOR` | List platform experiences/communities, inspect moderation action log, and hide/restore content or tombstone reported messages. |
| `GET /api/v1/admin/overview` | `ADMIN` | Live PostgreSQL counts and registration series (no fabricated engagement metrics or private DM scanning). |
| `GET /api/v1/admin/users`, `GET /api/v1/admin/users/:id`, `POST /api/v1/admin/users/:id/reactivate` | `ADMIN` | User directory, account inspection, and restriction revocation / reactivation. (`POST /api/v1/admin/users/:id/restrict` allows finite temporary restrictions for `MODERATOR`, while `FULL_SUSPENSION` and indefinite restrictions require `ADMIN`.) |
| `GET /api/v1/admin/appeals`, `POST /api/v1/admin/appeals/:id/resolve` | `ADMIN` | Review and decide moderation appeals (rejects self-review by non-`SUPER_ADMIN` original issuers; approvals revoke linked restrictions or restore content). |
| `GET/POST/PATCH /api/v1/admin/categories`, `GET/POST/PATCH /api/v1/admin/locations` | `ADMIN` | Create, edit display metadata, and activate/deactivate categories and towns without deleting referenced records. |
| `GET /api/v1/admin/audit-logs` | `ADMIN` | Paginated, filterable operational audit trail. |
| `PATCH /api/v1/admin/users/:id/role` | `SUPER_ADMIN` | Promote/demote platform staff roles (`USER`, `MODERATOR`, `ADMIN`, `SUPER_ADMIN`), protecting the final active `SUPER_ADMIN` and blocking self-modification. |


## Phase 9 response policy

Responses vary on Authorization. Mutable or identity-dependent data and private media use private no-store caching. Public covers, public club images and profile photos allow one day of browser caching when the request carries the current `v` value. Each client address can make 600 requests per minute (`429 RATE_LIMITED`) when the proxy identifies it. `timeframe=today` ends at midnight in India. The private community image routes return 404 when a current active membership cannot be verified. Readiness returns 503 when PostgreSQL cannot serve the Phase 8 schema.
