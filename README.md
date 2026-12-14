# Unplan

Unplan helps people discover, host, and join real-world activities such as bike rides, treks, jam sessions, meetups, and sports. North Bengal is the initial launch region. The app includes an illustrated local field guide, Neon managed authentication, profile onboarding and a member area.

## Prerequisites

- Node.js 24 LTS and npm.
- Access to the npm registry for dependency installation.
- A local or managed PostgreSQL database for readiness and migration commands. The apps can start with an empty `DATABASE_URL`.

## Configure authentication

Use the same Neon branch for the database and auth service. Configure email verification with codes and set the Auth URL in both apps, the private cookie secret in the frontend server environment, and the existing database URI in the backend. Enable the Google button only after configuring its provider. [Dashboard steps and environment variables](docs/SECURITY.md)

## Run locally

Open two PowerShell terminals from the repository root. In the first terminal, run the backend:

```powershell
cd backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd install
npm.cmd run db:generate
# After configuring DATABASE_URL for the existing database:
npm.cmd run db:migrate:deploy
npm.cmd run db:seed
npm.cmd run dev
```

In the second terminal, run the frontend:

```powershell
cd frontend
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd install
npm.cmd run dev
```

Copy each environment file once. On shells where npm runs directly, use `npm` in place of `npm.cmd`. Open [the frontend](http://localhost:3000). The backend listens on port 4000 and exposes [liveness](http://localhost:4000/api/v1/health) and [readiness](http://localhost:4000/api/v1/ready).

Set `DATABASE_URL` in `backend/.env` and restart the backend to enable readiness. [PostgreSQL setup](docs/DATABASE.md)

The frontend reads `NEXT_PUBLIC_API_URL`, which defaults to `http://localhost:4000/api/v1`. Set it before building when the backend lives at a different URL. Add the frontend's browser origin to the backend's `CORS_ORIGINS` if it differs from `http://localhost:3000`.

## Validate and build

Run these commands separately from `frontend/` and `backend/` after installing dependencies.

```powershell
npm.cmd run lint
npm.cmd run type-check
npm.cmd run build
npm.cmd start
```

Stop the dev process before starting the production build on the same port. In `backend/`, also run `npm.cmd run db:validate` and `npm.cmd test`. Tests use an isolated in-memory PostgreSQL-compatible database and local signing keys.

## Project documentation

- [Product vision](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database and migrations](docs/DATABASE.md)
- [API](docs/API.md)
- [Security](docs/SECURITY.md)
- [Decisions](docs/DECISIONS.md)
- [Progress and validation](docs/PROGRESS.md)
- [Coding agent guidelines](AGENTS.md)
