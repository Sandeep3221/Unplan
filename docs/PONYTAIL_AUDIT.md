# Ponytail audit

## Initial whole-tree audit

shrink Repeated API media URL resolution in public route metadata and profile rendering. Share the existing path rule from the dependency-free API module. [frontend/src/lib/api.ts, frontend/src/services/experiences.ts, frontend/src/app/experiences/[slug]/page.tsx, frontend/src/app/communities/[slug]/page.tsx, frontend/src/app/users/[username]/page.tsx].
delete Uncalled browser push endpoint lookup and unused public type exports. Remove the lookup and retain only internally used declarations. [frontend/src/lib/push/client.ts, backend/src/modules/notifications/notifications.validation.ts].
shrink Duplicate bearer scheme parsing. Share parsing between the protected and optional identity paths while preserving response behavior. [backend/src/modules/auth/neon.ts].
delete Direct font packages and S3 presigner have no source, script, test, or configuration callers. Retain the checked-in local fonts and backend-mediated storage. [frontend/package.json, backend/package.json].

Estimated removable: 28 application lines and 3 direct runtime dependencies.

Baseline counts every physical line including blanks in tracked or nonignored TS, TSX, JS, MJS and CSS under frontend/src, frontend/public, backend/src and both tests directories. Generated Prisma, Next build output, installed packages and third-party assets are excluded. Prisma schema and migration SQL were reviewed separately. Direct dependency counts use package manifests.

| Baseline | Frontend | Backend | Combined |
| --- | ---: | ---: | ---: |
| Application source lines | 24,027 | 15,421 | 39,448 |
| Test source lines | n/a | n/a | 3,900 |
| Direct runtime dependencies | 9 | 16 | 25 |
| Direct development dependencies | 9 | 12 | 21 |

## Final whole-tree pass

The final scan checked the app and test trees, migration chain, manifests, configuration, workflow, scripts and public assets. It found no further justified removable files or dependencies.

| Measure | Before | After | Change |
| --- | ---: | ---: | ---: |
| Frontend application lines | 24,027 | 24,182 | +155 |
| Backend application lines | 15,421 | 15,460 | +39 |
| Combined application lines | 39,448 | 39,642 | +194 |
| Test source lines | 3,900 | 4,044 | +144 |
| Frontend direct runtime dependencies | 9 | 7 | -2 |
| Backend direct runtime dependencies | 16 | 15 | -1 |
| Combined direct runtime dependencies | 25 | 22 | -3 |
| Frontend direct development dependencies | 9 | 10 | +1 |
| Backend direct development dependencies | 12 | 12 | 0 |
| Combined direct development dependencies | 21 | 22 | +1 |

- Simplification removed the unused notification type table, browser push endpoint lookup, and duplicate API media URL helpers. Shared bearer syntax eliminated the duplicate parser expression. The checked-in source files, assets, existing tests and migrations all have continuing uses.
- Removed direct dependencies were @fontsource-variable/jetbrains-mono, @fontsource-variable/plus-jakarta-sans and @aws-sdk/s3-request-presigner. Added one development dependency for deterministic browser regressions, @playwright/test.
- The net source increase includes the request CSP and authorization changes, transaction fences, and production PWA and metadata features. New regression coverage is counted separately.

Estimated additional removable lines and dependencies: 0.
