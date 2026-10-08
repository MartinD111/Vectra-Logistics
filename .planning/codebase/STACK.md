# Technology Stack

**Analysis date:** 2026-10-08. Verified from repository manifests/source. Versions below are declared values, not resolved transitive versions.

## Languages and runtime

- TypeScript/TSX: Express API, three Next.js apps, shared packages; API strict compiler configuration (`apps/api/tsconfig.json`).
- Python: matching/insertion/bundling/carrier scoring (`services/matching-engine/`). Production image declares Python 3.11; audit tests passed on host Python 3.14.4, so image-runtime parity remains unverified.
- SQL: PostgreSQL base/extensions/numbered migrations; no ORM.
- Node: API Dockerfile uses `node:24-alpine`; frontend production Dockerfiles use `node:18-alpine`. Align runtimes deliberately and test shipped images.
- npm workspaces: `apps/*`, `packages/*`, root `package-lock.json`.

## Applications and frameworks

| Surface | Source | Framework / entry | Default port |
|---|---|---|---|
| Shared backend | `apps/api` | Express `^4.18.2`, TypeScript `^5.3.2`, `src/server.ts` | 8080 |
| Dispatcher/logistics/delivery workspace surfaces | `apps/workspaces` | Next.js `14.0.3`, React `^18`, App Router | 3001 |
| Marketplace | `apps/marketplace` | Next.js `14.0.3`, React `^18` | 3000 |
| CMR | `apps/cmr` | Next.js `14.0.3`, React `^18` | 3002 |
| Matching engine | `services/matching-engine` | FastAPI `0.104.1`, Uvicorn `0.24.0.post1`, Pydantic `2.5.2` | 8000 internal |

Dispatcher/logistician/delivery separation is a product and authorization concern inside Workspaces; separate deployment artifacts do not exist for these roles.

## Storage and background infrastructure

- PostgreSQL 15 and Redis 7 compose images; raw SQL via `pg ^8.11.3`, Redis client `^4.6.10` and BullMQ `^5.76.0`.
- Python requirements declare Redis `5.0.1`, but current matching algorithms run in request memory.
- Started API workers: matching, email sync, event outbox, connector health checks, tender timeouts (`server.ts:146`). Telematics polling worker exists without a startup/scheduling caller.
- Uploads are API-local `uploads/` files served by Express; production compose has no upload volume or implemented object storage.
- Migrations: base `init.sql`, idempotent `extensions.sql`, 59 numbered SQL files at audit time, including excluded development admin seed; highest number 088; duplicate prefix 081. Migration numbers are distinct from GSD phases.
- Runner uses advisory lock, transactions per migration and full-filename `schema_migrations` ledger; excludes `017_seed_admin_user.sql`.

## Important dependencies

**API:** `jsonwebtoken ^9.0.3`, `bcrypt ^6.0.0`, `zod ^4.3.6`, `axios ^1.6.2`, `multer ^2.1.1`, `express-rate-limit ^8.5.2`, `socket.io ^4.7.2`, `pdfkit ^0.14.0`, `@google/generative-ai ^0.24.1`, `dotenv ^16.3.1`.

**Shared frontend:** TanStack React Query `^5.99.2`, `socket.io-client ^4.7.2`, `lucide-react ^0.294.0`, `next-themes ^0.4.6`, TailwindCSS `^3.3.0`; `@vectra/api-client`, `@vectra/auth`, `@vectra/data`, `@vectra/types`, `@vectra/ui`.

**Workspaces:** dnd-kit core `^6.3.1`/sortable `^10.0.0`/modifiers `^9.0.0`, Recharts `^3.9.1`, Leaflet `^1.9.4`/React Leaflet `^4.2.1`, `xlsx ^0.18.5`, `jszip ^3.10.1`, `jspdf ^4.2.0`, `html2canvas ^1.4.1`, `dompurify ^3.3.3`, `canvg ^4.0.3`, `idb-keyval ^6.2.2`.

**CMR:** XLSX/PDF/ZIP/image export libraries from `apps/cmr/package.json`.

**Python:** pinned FastAPI/Uvicorn/Pydantic/Redis, `requests==2.31.0`; development adds `pytest==8.4.2`. Six pure-algorithm test modules; HTTP-contract suite not found.

## Configuration and build

- API validates JWT/encryption secrets and `DEPLOYMENT_MODE` cloud/on-prem at startup; configured CORS/Socket.IO allowlist and `TRUST_PROXY_HOPS`.
- Browser `NEXT_PUBLIC_*` values need build/runtime-public-config handling. Production compose currently supplies them only at container runtime; builders receive VERSION only, while `.dockerignore` excludes `.env*`. Real-domain build is a release blocker.
- Frontend production images use standalone output and non-root `nextjs`. API image is single-stage and retains build tools/development dependencies; API/Python images have no non-root declaration.
- `.dockerignore` excludes env files, uploads, generated builds, node_modules, `.git`, `.planning`, Python caches.
- `VERSION` and `CHANGELOG.md` exist. package.json root/API 1.0.0 and frontend 0.1.0 are not progress/completion measures.

## Validation and release commands

- Root `npm test`: `scripts/test-api.mjs`; `npm run test:web`: `scripts/test-web.mjs`.
- `npm run typecheck`: API build plus three frontend `tsc --noEmit`; `build` runs workspace builds.
- `npm run test:setup`: dedicated test environment helper; API includes real database integration tests.
- Python audit: `python -m pytest -q -p no:cacheprovider`, **45 passed in 3.97s**, host Python 3.14.4.
- `npm run migrate`; `npm run install:on-prem`.
- No `.github` CI directory, Playwright/Cypress suite, checked-in scheduled backup automation or metrics collector found. External services may exist; repository cannot verify them.
- Dependency advisory triage, production image tests, fresh/upgrade schema drills, restore drill and role-based browser UAT remain release gates.

## Production constraints

Development/production compose and installer/migration mechanisms exist, but secure telemetry authentication, durable files/secrets, browser environment configuration, matching worker API/schema contract and truthful provider states need work. See `.planning/audits/2026-10-08-INTEGRATIONS-OPS.md` for concrete source evidence and acceptance gates.
