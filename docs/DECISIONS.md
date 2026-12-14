# Decisions

| Decision | Rationale |
| --- | --- |
| Independent npm applications | Frontend and backend can be installed, run, built, and deployed on their own schedules. |
| Express modular monolith | Start with one backend process and keep feature responsibilities explicit as the product grows. |
| PostgreSQL with Prisma 7 and the PostgreSQL driver adapter | A relational database and reviewed migrations support future product modeling. Prisma can generate the client before a database is configured. |
| Node.js 24 LTS and npm | Both applications share a toolchain. Node's TypeScript support runs the backend in development, and TypeScript emits JavaScript for production. |
| Neon managed Better Auth | Use the existing Neon project for identity and email workflows. Verify branch JWTs in Express and keep roles and profiles in application-owned tables. |
| Transactional profile edits | Update the parent user before replacing memberships so edits serialize and a failed constraint rolls back the whole change. |
| Separate liveness and readiness probes | Process health stays observable while PostgreSQL is unavailable. Readiness requires a successful query. |
| Start with an optional database connection | Developers can start both apps before PostgreSQL is available. A deployment can use the readiness probe to gate traffic until the connection works. |
