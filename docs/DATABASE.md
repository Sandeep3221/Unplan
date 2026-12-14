# Database

The backend uses PostgreSQL with Prisma ORM 7 and the PostgreSQL driver adapter (`@prisma/adapter-pg`). `backend/prisma.config.ts` configures the Prisma CLI. `backend/prisma/schema.prisma` declares the PostgreSQL datasource (`public` schema) and generates an ESM client under `backend/src/generated/prisma/`.

## Local and Managed PostgreSQL

1. Configure `DATABASE_URL` in `backend/.env` using a local PostgreSQL URI or your Neon PostgreSQL branch connection string.
2. Apply reviewed migrations with `npm run db:migrate:deploy` and generate the client with `npm run db:generate`.
3. Seed reference data idempotently with `npm run db:seed`.
4. Verify connectivity with `GET /api/v1/ready` (returns HTTP 200 after `SELECT 1`, or 503 when unavailable).

## Generation and Migrations

Run these commands from `backend/`:

| Command | Purpose |
| --- | --- |
| `npm run db:validate` | Validate `prisma/schema.prisma` offline. |
| `npm run db:generate` | Generate the Prisma client under `src/generated/prisma/`. |
| `npm run db:migrate:deploy` | Apply all pending committed migrations cleanly without resetting data. |
| `npm run db:seed` | Upsert locations, user interests, and experience categories idempotently. |

Never reset a shared or Neon branch database, and never modify Neon-managed auth tables outside `public`.

## Application Schema

### Phase 2 Tables (`20261214000100_application_users`)

- **`User`:** UUID primary key, unique `neonIdentityId`, normalized unique `username` (`^[a-z0-9_]{3,30}$`), `displayName`, `email`, optional `profileImageUrl` and `bio`, `locationId`, `role`, `status`, and `onboardingComplete` check constraint.
- **`Location`:** Supported towns (initial seed: Kalimpong, Darjeeling, Kurseong, Mirik, Siliguri in West Bengal, India).
- **`Interest` & `UserInterest`:** 12 seeded member interests linked via composite primary key `(userId, interestId)`.

### Phase 3B Tables (`20261214000200_experience_engine`)

- **`Category`:** UUID primary key, `name`, unique `slug`, optional `description`, `isActive`, `displayOrder`, and `[isActive, displayOrder]` index. Separate from member `Interest` records. Seeded with 11 categories: Biking, Adventure, Music, Sports, Social meetups, Photography, Travel, Food, Workshops, Local events, and Volunteering.
- **`Experience`:** UUID primary key, `hostId` (`User`, cascade delete), optional `categoryId` (`Category`, restrict delete), optional `locationId` (`Location`, restrict delete), unique shareable `slug`, `title`, `description`, `type` (`SPONTANEOUS | PLANNED | ORGANIZED`), `status` (`DRAFT | PUBLISHED | CANCELLED`), private `meetingPoint`, optional `destination`, optional `latitude`/`longitude`, UTC `TIMESTAMPTZ(3)` `startsAt`, `endsAt`, `publishedAt`, `createdAt`, `updatedAt`, `maxCapacity`, `joiningMethod` (`INSTANT | APPROVAL_REQUIRED`), and optional `requirements`.
  - **Integrity CHECK constraints:** `endsAt > startsAt`, `maxCapacity` between `1` and `500`, paired valid `latitude`/`longitude` bounds, and `Experience_published_required` ensuring `PUBLISHED` and `CANCELLED` records have complete required fields (`title`, `description`, `categoryId`, `locationId`, `meetingPoint`, `startsAt`, `endsAt`, `maxCapacity`).
  - **Discovery & host indexes:** `[status, startsAt]`, `[status, locationId, startsAt]`, `[status, categoryId, startsAt]`, `[hostId, status, updatedAt]`, and `[status, publishedAt]`.
- **`ExperienceMedia`:** UUID primary key, unique `experienceId` (`Experience`, cascade delete, enforcing one cover image per experience), unique `storageKey`, `mimeType` (`image/jpeg | image/png | image/webp`), `fileSize` (`1..5242880` bytes), and UTC `createdAt`.

### Phase 4 Tables (`20261214000300_participation_engine`)

- **`ExperienceParticipant`:** UUID primary key, `experienceId` (`Experience`, cascade delete), `userId` (`User`, cascade delete), `status` (`ParticipationStatus`: `PENDING | CONFIRMED | REJECTED | WITHDRAWN | REMOVED`), optional `message` (max 300 chars in validation), UTC `requestedAt`, optional `confirmedAt`, optional `decidedAt`, `createdAt`, and `updatedAt`.
  - **Constraints & Indexes:** Unique composite constraint `[experienceId, userId]` plus indexes on `[experienceId, status, requestedAt]`, `[userId, status, updatedAt]`, and `[experienceId, confirmedAt]`.
- **`SavedExperience`:** Bookmark join table with `userId` (`User`, cascade delete), `experienceId` (`Experience`, cascade delete), UTC `createdAt`, composite primary key `(userId, experienceId)`, and index on `[userId, createdAt]`.

### Phase 5 Tables (`20261214000400_communities_engine`)

- **`Community`:** UUID primary key, `ownerId` (`User`, cascade delete), `categoryId` (`Category`, restrict delete), `locationId` (`Location`, restrict delete), `name`, unique `slug`, `description`, optional `guidelines`, `visibility` (`PUBLIC | PRIVATE`), `status` (`ACTIVE | ARCHIVED`), optional server-generated avatar & cover storage metadata (`avatarStorageKey`, `coverStorageKey` with size/MIME CHECK constraints), and discovery indexes (`[status, visibility, updatedAt]`, `[status, locationId, updatedAt]`, `[status, categoryId, updatedAt]`, `[ownerId, status]`).
- **`CommunityMember`:** UUID primary key, `communityId`, `userId`, `role` (`OWNER | MODERATOR | MEMBER`), `status` (`PENDING | ACTIVE | REJECTED | LEFT | REMOVED`), optional `requestMessage` (300 chars), `requestedAt`, `joinedAt`, `decidedAt`, unique `[communityId, userId]`, and indexes `[communityId, status, role, joinedAt]` and `[userId, status, updatedAt]`.
- **`CommunityPost` & `CommunityPostMedia`:** Chronological posts (`type`: `DISCUSSION | ANNOUNCEMENT`, `isPinned`, `content` up to 2000 chars) indexed by `[communityId, isPinned, createdAt]`, with optional 1-to-1 photo attachment (`CommunityPostMedia` enforcing MIME and 5 MB limits).
- **`CommunityPostLike` & `CommunityPostComment`:** Composite PK `[postId, userId]` preventing duplicate likes, and plain-text comments (up to 500 chars) indexed by `[postId, createdAt]`.
- **`Experience.communityId`:** Nullable `UUID` foreign key referencing `Community` (`onDelete: Restrict`) indexed by `[communityId, status, startsAt]`.
