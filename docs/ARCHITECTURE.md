# Architecture

The two npm applications remain independently deployable. Express is the modular monolith for application data and authorization.

## Request flow

1. A visitor signs in through the Next.js auth interface. The catch-all auth route proxies provider operations to Neon's managed Better Auth service.
2. Next.js checks the session for member pages. The account client obtains a JWT through the SDK for each API call and sends it to Express as a bearer token.
3. The auth middleware verifies the branch signing key and token claims. The user module synchronizes the verified subject, checks local account status, then reads or writes that user's profile.
4. Onboarding and profile changes use one Prisma transaction. The database enforces unique usernames, unique provider subjects and valid location and interest references.

## Responsibilities

- Frontend routes live under `src/app/`. `(member)/` contains the protected application. Shared brand, fields, forms and member navigation live under `src/components/`. Design tokens, typography, layout, focus states and responsive styles live in `src/app/globals.css`. Account API calls live in `src/services/account.ts`.
- In Express, `src/app.ts` composes routes and middleware. `src/server.ts` owns the HTTP server, database client and graceful shutdown. `modules/auth/` verifies identities. `modules/users/` contains HTTP handlers, validation and profile persistence. `modules/health/` exposes public probes independently of authentication.
- Prisma manages application tables in the public schema. Neon owns its authentication tables and email/OAuth workflows. Cloudflare R2 and real-time communication remain future integrations.
