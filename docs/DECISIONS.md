# Decisions

| Decision | Rationale |
| --- | --- |
| Independent npm applications | Frontend and backend can be installed, run, built, and deployed on their own schedules. |
| Express modular monolith | Start with one backend process and keep feature responsibilities explicit as the product grows. |
| PostgreSQL with Prisma 7 and the PostgreSQL driver adapter | Relational constraints, composite discovery indexes, and reviewed migrations support application modeling. |
| Node.js 24 LTS and npm | Both applications share a toolchain with native TypeScript execution in development and compiled output in production. |
| Neon managed Better Auth | Neon manages identity and email workflows; Express verifies branch JWTs and owns application authorization. |
| Transactional profile and lifecycle edits | Atomic conditional updates and transactions prevent race conditions on onboarding, publishing, cancelling, and cover updates. |
| Separate `Category` and `Interest` tables | Experience categories govern activity discovery and browsing independently from member profile interests. |
| Derived temporal states without cron jobs | Computing `UPCOMING`, `ONGOING`, and `COMPLETED` from UTC `startsAt`/`endsAt` timestamps avoids scheduled job infrastructure and stale state bugs. |
| Backend-mediated cover retrieval + `sharp` sanitization | Serving covers through Express enforces real-time draft privacy without exposing private bucket URLs or storing expiring signed URLs, while `sharp` validates codecs and strips EXIF/GPS metadata. |
| S3 `forcePathStyle: true` for Neon Object Storage | Neon Object Storage uses path-style S3 addressing and `requestChecksumCalculation: "WHEN_REQUIRED"`. |
| Optional storage startup | Leaving `AWS_*` storage config optional ensures health checks, profiles, and text-only experiences continue functioning if storage is unconfigured or offline. |
| Row-level `FOR UPDATE` locking for capacity enforcement | Locking the parent `Experience` row inside `db.$transaction` serializes concurrent instant joins, host approvals, and capacity reductions so `CONFIRMED` counts cannot exceed `maxCapacity`. |
| Historical `ExperienceParticipant` preservation & rejoin rules | Withdrawing/leaving/rejection/removal transitions record statuses rather than deleting rows: `WITHDRAWN` users may rejoin eligible experiences, whereas `REJECTED` and `REMOVED` users cannot self-rejoin. |
| Separated private meeting-point delivery | Keeping `meetingPoint` and coordinates out of cacheable public `GET /experiences/:slug` responses and unlocking them via authenticated `participation` / `account/participations` calls prevents private location leaks. |
| Single `Experience` model with optional `communityId` | Reusing the Experience Engine and Participation Engine for community-hosted activities avoids parallel pipelines while allowing uniform discovery and private-club visibility filtering. |
| Bearer-mediated private media & Next.js `not-found` client hydration | Serving private post photos and private club experience covers behind `optionalActiveMember` + `AuthorizedMediaImage`, and resolving private club slugs cleanly in the browser when SSR lacks a Bearer JWT, keeps auth out of URLs and preserves real HTTP 404 responses for non-members. |
