# Deployment

## Hosts and configuration

Use Node.js 24 or newer, HTTPS on both origins, a Next.js host supporting request-time rendering, and an always-running Express process for the notification worker. Configure a PostgreSQL connection from Neon for runtime and a separately controlled direct connection for manual migrations. Keep the default local bind behind a same-host reverse proxy. Enable TRUST_LOOPBACK_PROXY only with a loopback peer that replaces forwarded headers and prevents direct access to the application port. Preserve certificate and host verification when updating the PostgreSQL driver. Configure ingress request limits, timeouts and rate limits, especially for Auth and uploads.

| Location | Required configuration |
| --- | --- |
| Frontend build and runtime | NEXT_PUBLIC_SITE_URL is the canonical HTTPS origin. NEXT_PUBLIC_API_URL is the HTTPS Express URL ending in /api/v1. Use the same values when building and starting. |
| Frontend runtime | NEON_AUTH_BASE_URL and a generated NEON_AUTH_COOKIE_SECRET of at least 32 characters. Set NEXT_PUBLIC_GOOGLE_AUTH_ENABLED at build time only if configured. Set NEON_REALTIME_URL to the same secure endpoint as the backend to allow it in CSP. |
| Express runtime | NODE_ENV=production, CORS_ORIGINS as exact HTTPS frontend origins, DATABASE_URL with explicit sslmode=verify-full, the same NEON_AUTH_BASE_URL and an appropriate HOST/PORT. Leave LOG_LEVEL at info or stricter. Keep a notification-enabled instance continuously available. |
| Optional integrations | Configure the private S3-compatible bucket, Neon Realtime and VAPID settings in complete groups from backend/.env.example. Keep provider and cookie secrets in the host secret store. |

Review the branch-specific Auth trusted origins, redirect URLs and email verification settings in Neon. Verify cookie attributes in an HTTPS browser. Verify actual project restore windows and size the application pool and process count for the Neon connection limits. [Neon Auth production checklist](https://neon.com/docs/auth/guides/production-checklist), [Neon pooling](https://neon.com/docs/connect/connection-pooling), [Neon Realtime](https://neon.com/docs/realtime/how-it-works).

## Regions

Keep the API, the database and page rendering in one region. Each database query waits for a round trip between the API host and PostgreSQL.

- Neon runs in Singapore (`ap-southeast-1`).
- `frontend/vercel.json` renders pages in Singapore (`sin1`). It applies when Vercel's root directory is `frontend`.
- On 26 December 2026 the Render service resolved to `gcp-us-west1`, and one query added about 210 ms. Render cannot move an existing service, so create a new web service in Singapore with the same settings, update `NEXT_PUBLIC_API_URL` in Vercel, redeploy the frontend and then remove the old service.
- A sleeping API host delays the first visitor and pauses reminders. The first request after a quiet spell took 24.5 seconds. Use an always-on instance. An always-on notification worker also keeps the Neon compute awake, so check the plan's compute allowance.

## Startup and rollback

1. On an approved isolated branch, review existing migration status and test the complete migration chain. Review a backup and restore before the target migration. Apply reviewed pending migrations with npm run db:migrate:deploy from backend using the direct target URL under operator control. Keep Phase 8 migration 20261215000200_trust_safety_admin in the chain. Phase 9 adds no schema migration.
2. Install and build each app with npm ci and npm run build. Run npm run db:seed only where required, after reviewing its upserts. Use npm run admin:bootstrap only for an empty Super Admin registry and a verified on-boarded operator account.
3. Start the backend with npm start and verify /api/v1/health returns 200. /api/v1/ready returns 200 when the database and Phase 8 table are available, and 503 otherwise. Start the frontend with npm start and verify the production CSP, same-origin Auth proxy, private caches and browsers using E2E_TEST_PLAN.md.
4. Record the app versions and migration state. For an application regression, revert both deployable builds only after confirming schema compatibility. Keep additive schema in place. If data recovery is required, restore to a separate branch first and compare data and worker state before any operator-approved cutover.
5. Verify WSS authorization and expiry. Existing capabilities issued before this change retain their original provider expiry. Allow older capabilities to expire or coordinate controlled rotation before relying on the new SQL for every active capability.

## Operations and data lifecycle

- Alert on probe failures, elevated HTTP 5xx responses, upload failures, failed or aging outbox events, expired processing leases, delayed reminders and repeated worker failures. Correlate HTTP failures with X-Request-Id. Do not collect request bodies, Authorization, cookies, websocket capabilities, message data, precise meeting points or report evidence. No monitoring installation was verified.
- On PostgreSQL failure keep the process observable, check /ready and provider status, and inspect backlog aging after service returns. Neon Realtime failure should keep REST and polling available. Storage failure should affect media paths, and push failure should leave durable in-app notifications available. External push is best-effort.
- On credential or staff compromise, restrict privileged ingress, revoke sessions through the provider, rotate affected credentials and verify dependent services with new credentials. Preserve redacted audit evidence. The locally configured database password and frontend cookie secret matched historical template values during the audit. Rotate or revoke both, validate replacements and coordinate history cleanup with repository owners and existing clone/fork holders. History cleanup alone does not revoke credential validity.
- Record restore point and data-loss objectives, set a suitable history window, periodically produce an encrypted off-provider backup if required by policy and test restores to an isolated branch. Include separate private object backup/inventory, since database history does not restore the bucket. [Neon instant restore](https://neon.com/docs/introduction/branch-restore), [Neon Object Storage](https://neon.com/docs/object-storage).
- The worker removes processed events after 14 days, terminal reminders after 30 days and read notifications after the configured period, 90 days by default. It clears report snapshots once their existing evidence expiry passes. Failed event retention, unread records, retained moderation metadata and audit events still need a documented policy. Keep an approved process for legal holds before offering public retention promises.
- Account deletion and export are not implemented as complete workflows. Define identity removal, app-owned data removal or anonymization, attachment ownership, moderation exclusions, retained audit records and backups. Approve a written privacy policy, terms and deletion request process before launch.
- Inventory orphaned storage objects against app references on an approved staging copy first. Use a dry-run manifest and explicit operator approval before deleting anything, including abandoned objects from failed replacement cleanup. No live cleanup was run.

Require both CI jobs on protected branches, require review for migrations and production configuration, and keep deployment and migration approvals independent of CI. No repository settings were changed.
