# Database

The backend uses PostgreSQL with Prisma ORM 7 and the PostgreSQL driver adapter. `backend/prisma.config.ts` configures the Prisma CLI. `backend/prisma/schema.prisma` declares the PostgreSQL datasource and generates an ESM client under `backend/src/generated/prisma/`. [Prisma 7 configuration reference](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference)

## Local PostgreSQL

1. Start an existing local PostgreSQL installation. Create an application database, such as `unplan`, and a dedicated login with access to it.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` to the connection URI. Use the form `postgresql://USER:PASSWORD@127.0.0.1:5432/DB_NAME`. Replace the placeholders and percent-encode reserved characters in credentials.
3. Restart the backend and request `GET /api/v1/ready`. A 200 response confirms the app can execute a query.

## Managed PostgreSQL

Use the provider's PostgreSQL URI and TLS configuration. Configure network access for the app host and use the provider's CA when required. Use a pooler endpoint for runtime traffic when supported. For commands that require a direct connection, supply the direct URI as `DATABASE_URL` in the migration environment.

## Generation and migrations

Run these commands from `backend/`. Client generation and schema validation can run with an empty `DATABASE_URL`.

| Command | Purpose |
| --- | --- |
| `npm run db:validate` | Validate the schema and datasource configuration. |
| `npm run db:generate` | Generate the ignored Prisma client. Dev, build, and type-check scripts also generate it. |
| `npm run db:migrate:dev -- --name <name>` | Generate and apply a migration for a reviewed schema change against a development database. Ensure access to a shadow database. |
| `npm run db:migrate:deploy` | Apply committed pending migrations in a deployed environment. |

## Application schema

The additive Phase 2 migration creates User, Location, Interest and UserInterest in the public schema. Apply it with `npm run db:migrate:deploy`, then run `npm run db:generate` and `npm run db:seed`. Use the existing branch's direct connection for migrations. Keep the connection's search path on public. The migration runs in a transaction. If existing tables conflict, inspect the migration history and resolve the conflict before retrying. Never reset a shared database.

Users have UUID primary keys and unique Neon identity subjects. Profile fields can be empty until onboarding. Usernames are normalized to lowercase and constrained by a unique index and a format check. A completed profile requires a username, display name and location. Each user belongs to at most one location and may have several interests. The join table has a composite primary key. User deletion removes membership rows. Referenced locations and interests are protected from deletion.

The seed upserts five North Bengal locations and twelve interests using stable natural keys. Rerunning it preserves existing relations. The provider-managed auth schema is outside Prisma's application schema.

Readiness runs `SELECT 1` through the shared Prisma client. An empty connection URI or failed query yields HTTP 503. The runtime configures two-second PostgreSQL connection and query timeouts.
