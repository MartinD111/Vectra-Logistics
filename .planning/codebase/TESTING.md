# Testing — current map

Analysis date: 2026-10-08. Supersedes July mapping claiming no tests existed.

## Implemented runners

- API: Node built-in node:test, ts-node/register, 107 co-located .test.ts files. Root npm test uses scripts/test-api.mjs, recursively discovers files, concurrency4 and refuses a database other than local vectra_test loaded from ignored .env.test.local.
- Test setup: scripts/test-environment.mjs provisions labelled isolated PostgreSQL15 container and migrations. Never bypass the database guard for production data.
- Workspaces: scripts/test-web.mjs recursively discovers 60 Workspaces .test.ts files; Node runner with explicit CommonJS/JSX compiler options. It does not discover CMR (2 files) or Marketplace (1 file). Normal web totals therefore omit those surfaces.
- Python: pytest, six matching-engine test files. Docker runtime3.11; host audit used3.14.4. Test/build parity remains a gate.
- Browser E2E: no root Playwright/Cypress harness or .github/workflows directory found. Prior manual route smoke exists in planning, but is render-only.

## Current executed baseline

API742 tests:741passed/1skipped/0failed. Workspaces161passed. Separate CMR/Marketplace6passed. Python45passed. API and all frontend typechecks, Workspaces lint (warnings) and API+three Next production builds passed. npm audit returned32 vulnerability entries (2critical/22high/8moderate). Exact scope, commands and limitations: ../audits/2026-10-08-VALIDATION.md.

## Evidence categories

Existing tests mix pure behavioral tests, React static rendering/DOM fakes, source-string contracts, mocked repositories/fetch, real HTTP and real isolated database integration. File/suite names containing E2E do not certify real provider/queue/browser deployment. Phase94 tests mostly stub db.connect; SQL text FOR UPDATE assertions are not a full concurrent PostgreSQL invariant proof. One EDI cancellation-error test is skipped. LTL tests mock matching HTTP.

Important gaps despite green totals: quick Assign succeeds without persisted load ID; other tenant admin reads; forged public connector/hardware ingress; tender/load winner atomicity; LTL retry/outbox duplication; CMR account storage; invoice crash/numbering; provider transport/replay; fresh+upgrade+restore Docker deployment. Regression should assert actual effect and absence of unauthorized effect.

## Required release system

1. Discover all three frontends plus API/Python in CI; locked install/typecheck/lint/build/dependency scan.
2. Real-DB two-tenant negative tests, concurrent start/accept/expire and injected failure during invoice/load/outbox commits.
3. Authenticated browser personas: dispatcher/logist/Delivery/driver/finance, actual saved state after refresh, mobile/keyboard/focus, autosave/AI cancellation.
4. Real queue-to-engine-to-DB scoring and recovery, one outbox projector effect after crash/retry.
5. Provider sandbox contracts for enabled Outlook/EDI/spot/telemetry; generation/simulation must not pass as delivery.
6. Clean schema install and old-ledger upgrade, persistent documents/secrets, backup restore and rollback.

Do not add tests that only mirror implementation. Prefer observable multi-step outcomes and cross-entry-point invariants. Current framework is sufficient; introducing another runner is not a prerequisite.
