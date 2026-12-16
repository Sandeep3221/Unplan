# Unplan



Unplan helps people discover, host, and join real-world activities such as bike rides, treks, jam sessions, meetups, workshops, and sports. North Bengal is the initial launch region.

## Prerequisites




- Node.js 24 LTS and npm.
- PostgreSQL database (local or Neon PostgreSQL branch) for readiness and migrations.
- Neon Auth configuration for sign-in and verified sessions.
- Neon Object Storage credentials (`uploads` private bucket) for experience cover image uploads.

## Configure Environment

Copy `.env.example` in each app (`backend/.env` and `frontend/.env.local`). Never commit secrets.

- **Backend (`backend/.env`):** Set `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `CORS_ORIGINS`, and optional services: Neon Object Storage (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `STORAGE_BUCKET=uploads`), Neon Realtime (`NEON_REALTIME_URL`, `NEON_REALTIME_SECRET`), Web Push VAPID (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), and notification worker tuning (`NOTIFICATION_WORKER_ENABLED`, `NOTIFICATION_POLL_INTERVAL_MS`, `REMINDER_POLL_INTERVAL_MS`, `NOTIFICATION_RETENTION_DAYS`).
- **Frontend (`frontend/.env.local`):** Set `NEXT_PUBLIC_API_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, and `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`. Set `NEXT_PUBLIC_SITE_URL` for production canonicals and `NEON_REALTIME_URL` for the frontend CSP when Realtime is enabled.

See [Security and Neon setup](docs/SECURITY.md) and the [deployment runbook](docs/DEPLOYMENT.md).

## Database Migrations & Seed

Run from `backend/` once `DATABASE_URL` is configured:

```powershell
cd backend
npm.cmd install
npm.cmd run db:generate
npm.cmd run db:migrate:deploy
npm.cmd run db:seed
npm.cmd run admin:bootstrap -- --username <existing-onboarded-username>
npm.cmd run dev
```

`admin:bootstrap` promotes an existing active, onboarded account to `SUPER_ADMIN` only if no `SUPER_ADMIN` exists yet, and records the action in `AdminAuditLog`.

## Run Frontend

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open [the frontend](http://localhost:3000). The backend listens on port 4000 and exposes `/api/v1/health`, `/api/v1/ready`, `/api/v1/categories`, `/api/v1/locations`, `/api/v1/experiences`, and `/api/v1/account/*`.

## Validate and Build

Run separately in `backend/` and `frontend/`:

```powershell
npm.cmd run lint
npm.cmd run type-check
npm.cmd run build
```

In `backend/`, also run `npm.cmd run db:validate` and `npm.cmd test` (uses isolated PGlite and mocked storage).

Both apps run on the [CI workflow](.github/workflows/ci.yml). The [browser and provider test plan](docs/E2E_TEST_PLAN.md) lists the fixtures and pending live checks. Review the [launch checklist](docs/LAUNCH_CHECKLIST.md) before release.

## Project Documentation

- [Product vision](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database and migrations](docs/DATABASE.md)
- [API](docs/API.md)
- [Security](docs/SECURITY.md)
- [Decisions](docs/DECISIONS.md)
- [Progress and validation](docs/PROGRESS.md)
- [Coding agent guidelines](AGENTS.md)
