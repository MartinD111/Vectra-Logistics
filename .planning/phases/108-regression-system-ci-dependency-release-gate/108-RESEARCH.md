# Phase 108 research — initial automated coverage slice

2026-10-22, repository inspection.

- `test-web.mjs` walks only `apps/workspaces/src` and `packages/ui/src`; four existing CMR/Marketplace test files are silently omitted. One Workspaces tsconfig is applied to all files. The `ts-node/register` runtime is available through the API package.
- Existing CMR archive tests contain unannotated assertion-function bindings and a generic async-storage test double that do not satisfy strict TypeScript. Keep the behavioral assertions and repair only their typing when enabling normal discovery.
- No `.github/workflows` directory exists. Use independent jobs so one failing surface cannot conceal results from others. Use `npm ci`, existing manifests/locks and the existing isolated database script, rather than an alternate database migration path.
- `test-environment.mjs setup` creates a labeled disposable PostgreSQL 15 container and refuses unrelated configuration. `test-api.mjs` restricts access to local `vectra_test`; CI should reuse both unchanged.
- Matching engine has `requirements-dev.txt` with pytest and runtime requirements; tests run from its own directory. Python 3.11 matches documented service runtime. Local host currently reports 3.14.4, so host evidence and CI runtime evidence must be distinguished.
- Known frontend baseline failures are documented by 97.10. Reproduce and inspect each before deciding whether it is obsolete contract coverage or a product defect; never suppress errors to make CI green.

Official CI references checked: https://github.com/actions/setup-node/blob/main/README.md and https://github.com/actions/setup-python/blob/main/README.md. Use supported setup action releases and read-only repository permissions. Workflow creation is local configuration, not proof of hosted execution or branch protection.

Clean Python 3.11 reproduced missing httpx collection errors with the existing dev requirements. TestClient depends on httpx (https://fastapi.tiangolo.com/tutorial/testing/); httpx 0.28 removed the app argument (https://github.com/encode/httpx/releases/tag/0.28.0). The pinned FastAPI 0.104.1 resolves Starlette 0.27.0, whose TestClient still passes app. Added httpx 0.27.2 to dev requirements and verified all 55 tests in a fresh disposable container. This is a compatibility repair, not a runtime framework upgrade or dependency-security closure.

## Validation architecture

Use an actual subprocess runner regression with temporary app trees: discover all surfaces; compile TS/TSX; retain filtering; fail on no match; fail on Marketplace/CMR failures while continuing remaining suites. Then run actual repository suites and typechecks. CI YAML can be parsed locally, and job commands run locally where available; hosted Actions status remains unobserved until a push/run.
