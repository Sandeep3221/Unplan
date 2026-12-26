# Unplan project guidelines

Every coding agent must read this file and inspect the relevant implementation and documentation before modifying the project.

## Product and architecture

- Unplan helps people discover, host, and join in-person activities. North Bengal is the initial region. See [PRODUCT.md](docs/PRODUCT.md) for scope.
- Keep `frontend/` and `backend/` independently installable and runnable with npm. The backend is a modular monolith with PostgreSQL. Obtain approval before major architectural changes.
- Use Next.js App Router, TypeScript, Tailwind CSS, and ESLint in the frontend. Put routes in `src/app/`, reusable components under `src/components/`, and supporting code in `hooks/`, `services/`, `lib/`, `types/`, or `utils/` as appropriate. Follow `frontend/AGENTS.md` for mobile-first design tokens, typography, iconography, motion, mutually exclusive UI states, and accessibility conventions.
- Use Express and strict TypeScript in the backend. Keep app composition in `src/app.ts` and HTTP startup and shutdown in `src/server.ts`. Put domain modules in `src/modules/` (`auth/`, `health/`, `users/`, `experiences/`, `participation/`, `communities/`, `messaging/`, `notifications/`, `reports/`, `moderation/`, `admin/`) and shared configuration, middleware, and infrastructure in `config/`, `middleware/` (`errors.ts`, `rate-limit.ts`), and `lib/` (`api-response.ts`, `http-error.ts`, `image.ts`, `log-error.ts`, `prisma.ts`, `realtime.ts`, `storage.ts`).

## Engineering principles

- Write simple, explicit TypeScript an intermediate full-stack developer can maintain independently. Use meaningful names, straightforward functions, predictable control flow and comments only for non-obvious logic.
- Avoid unnecessary wrappers, complex generics, dependency injection frameworks and design patterns. Use direct Prisma queries and introduce layers only when they clarify responsibilities.
- Keep validation, errors and response envelopes consistent. Preserve security, uniqueness, atomic updates and referential integrity as code evolves.
- Next.js owns the Neon managed Better Auth interface and session handlers. Express verifies signed identities and owns application authorization. Prisma manages only application tables. Keep credentials and tokens out of browser storage, URLs and logs. The member session owns the in-memory JWT and query caches. Preserve session scoping, resource authorization and cache teardown.

## Implementation conventions

- In feature modules, use routes for HTTP wiring, controllers for request and response handling, services for business logic, and repositories for database access where those responsibilities exist. Keep those boundaries clear and add layers only when they have work to do.
- Reuse existing code, avoid duplicated functionality, unnecessary dependencies, and unrelated rewrites, and preserve backward compatibility where applicable.
- Keep API routes under `/api/v1`. Follow the documented response envelopes, validate untrusted input and configuration with Zod, and route unexpected errors through the central error handler. Use Pino for structured logging.
- Use the shared Prisma client for PostgreSQL access. Keep models in `backend/prisma/` and version reviewed migration files. Parameterize raw queries and keep database access out of controllers.
- Keep secrets in environment configuration. Commit credential-free examples only. Use explicit CORS origins, Helmet, and bounded request bodies. Keep credentials, personal data, and internal error details out of responses and logs.

## Validation and documentation

- Run lint, type checks, and production builds for each affected app. Test changed behavior through its normal entry points. Verify backend probe status codes and check live database behavior when an authorized connection is available.
- After every implementation, update relevant documentation and [PROGRESS.md](docs/PROGRESS.md) with completed work, validation, known issues, and pending work. Update this file whenever architecture, conventions, or module responsibilities change. Keep documentation aligned with the code.


- Keep test-provider fixtures separate from live credentials. For notification workers, commit in-app data and the owned event transition together. Deliver optional push after commit.
