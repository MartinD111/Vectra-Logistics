# Automated regression checks

Run from the repository root after `npm ci`, using Node 24. CI is defined in
`.github/workflows/regression.yml` for pushes, pull requests and manual runs.
Each frontend build, the combined frontend tests, API, migrations and Python run as independent
jobs; failure in one job does not cancel the other frontend matrix entries.

## Frontends

```sh
npm run test:web
npm run typecheck:web
npm run lint --workspace @vectra/workspaces
npm run build:workspaces
npm run build:marketplace
npm run build:cmr
```

`test:web` first exercises the runner itself using disposable subprocess fixtures,
then discovers `.test.ts` and `.test.tsx` recursively in Workspaces, Marketplace,
CMR and shared UI. Each app uses its own tsconfig; shared UI uses Workspaces.
All selected app suites run even after one fails; any failure returns nonzero.

List tests without executing them, or select files by repository-relative path
substring (multiple filters are ORed):

```sh
node scripts/test-web.mjs --list
node scripts/test-web.mjs cmr marketplace
node scripts/test-web.mjs draftRecovery.test saveQueue.test
node --test scripts/test-web.test.mjs
```

A filter matching no test fails rather than reporting a false green. These are
Node/React unit and contract checks, not authenticated browser or provider UAT.

## API and database

With Docker running and Python 3.11 development dependencies installed (see
Matching engine below):

```sh
npm run test:setup
npm test
npm run build:api
```

Setup creates/reuses only `vectra_validation_postgres`, labeled
`com.vectra.purpose=automated-validation`, with PostgreSQL 15 on a dynamic loopback
port. It applies the existing migration runner to `vectra_test`. Random test
credentials stay in ignored `.env.test.local`; never commit or upload that file.
The API runner refuses nonlocal databases and names other than `vectra_test`.
CI uses exactly these commands; no development or production credentials are needed.
The API CI job installs Python separately because one retained internal controller
integration launches the local matching engine. Its tests do not enable the
production LTL routes, which remain Coming soon and are checked separately.

Applying current migrations on the test database is not evidence that an old
production schema upgrades correctly, that restore works, or that every business
mutation has a real-database concurrency test.

## Migration contracts

With Docker running, from the repository root:

```sh
npm run test:migrations
```

This builds the API and runs its actual compiled migration CLI against four
databases (fresh, base-only, upgrade and concurrent) in a new PostgreSQL 15 container
on a dynamic loopback port. The command
generates credentials in memory, ignores inherited `DATABASE_URL`, and removes
only its own container and anonymous volumes after verifying its unique label
and immutable container ID. The existing API test environment stays separate.
`DOCKER_BINARY` can select the Docker executable.

The four real-database checks cover:

- Empty install: exact release filename ledger, both 081 files, exclusion of the
  development admin seed, and schema/ledger timestamp stability on rerun. The
  runner must not recreate the credentials table retired by migration 034.
- Preexisting base-only schema: bootstrap extensions still apply when needed,
  and its final schema matches an empty install.
- Reconstructed pre-087 upgrade: historical `021_tendering_edi_correlation.sql`
  ledger retained; two tenants' credit balances, page/config data and tender/EDI
  links preserved; workspace module/settings defaults backfilled. An injected
  failure on the 088 ledger insert must roll back both its DDL and ledger entry,
  preserve committed 087 and allow retry. Later tenant settings survive rerun.
- Two deployments: both CLI processes are observed waiting on the advisory lock,
  then every migration is applied exactly once. Fresh, upgraded and concurrently
  installed schema dumps must match, including indexes, constraints and triggers.

Fixture provenance and its synthetic baseline limitations are recorded in
`scripts/fixtures/migrations/README.md`. This gate does not prove every deployed
historical schema, real production data or backup restore compatibility. CI runs
the same command independently of the API suite; hosted results need a real run.

## Matching engine

Use a Python 3.11 virtual environment, then from `services/matching-engine`:

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

The existing requirements pin direct dependencies; a fully resolved Python lock
and dependency remediation remain future release-gate work. Running existing
regressions does not expand the deferred matching/LTL product scope.
The development requirements include httpx 0.27.2 for the pinned Starlette 0.27
TestClient; installing only runtime requirements is insufficient to collect the API tests.

## Evidence and remaining gates

Phase 108 starts with automated coverage slice 108-01. A locally validated workflow
does not prove a hosted Actions run passed or enable required branch checks.
First hosted execution, browser/tenant E2E, concurrency coverage reconciliation,
broader historical upgrade/restore tests, dependency remediation and performance evidence
remain open. Phase 97.10 and 97.8 real-world acceptance remain pending separately.
