---
phase: 108-regression-system-ci-dependency-release-gate
plan: 01
status: implemented_with_api_gate_open
completed: 2026-10-22
requirements: [QA-01, QA-02]
---

# 108-01 — All-surface regression discovery and CI

Default frontend tests now cover Workspaces, Marketplace, CMR and shared UI using each app's own strict TypeScript configuration. Added deterministic inventory/list/filtering and subprocess tests proving that failures in formerly omitted apps fail the combined command while other suites still run.

Repaired CMR test typing, stale switcher/dictionary assertions, and missing `invite`/`clients` route allowlist entries with targeted redirect checks. Removed four invalid ESLint suppression comments. Added independent GitHub Actions jobs for frontend tests, three frontend typecheck/build entries, isolated API build/tests and Python 3.11. Clean Python verification exposed a missing TestClient development dependency; compatible httpx is now pinned in requirements-dev.

## Commits

- `238fb6e` — discover and run every frontend surface, with subprocess regression checks.
- `03f497c` — strict CMR typing, accurate shell expectations and route allowlists.
- `1b8b182` — remove references to unavailable lint rules.
- `5168439` — independent CI jobs, Python test dependency, local testing documentation.

## Verification

- PASS: 716 frontend tests (703 Workspaces/shared UI, 2 Marketplace, 11 CMR), plus 3 runner subprocess checks.
- PASS: three frontend typechecks/builds, API build, Workspaces lint (warnings remain).
- PASS: existing isolated DB setup; npm clean-install dry run; workflow YAML parse/action tag verification.
- PASS: 55 Python tests in a disposable clean Python 3.11 environment, installed from the pinned dev requirements (7 TestClient deprecation warnings).
- NOT GREEN: unchanged API suite emitted seven failure reports and retained four worker processes. Stopped only the task-owned runner tree after recording the outstanding workers. No completed aggregate result claimed. 108-02 captures the next automated investigation.
- UNOBSERVED: hosted Actions run and required branch checks. No push or public release performed.

## Scope and deviations

User requested independent work while 97.10 waits for real-world testing. Phase 108 explicitly permits early critical checks. GSD planning/research/review/execution were performed sequentially inline; no delegated agents or new worktrees. Existing root STATE/ROADMAP and four 97.8 planning modifications preserved and excluded from commits except for new, narrow Phase 108 tracking changes.

Source-backed baseline fixes and the clean Python dependency repair were necessary to make the new gate actionable. The API failures require focused diagnosis rather than broad operational changes, so they remain visible and blocking in the next plan. This is completion of the infrastructure implementation slice, not a passing API or phase-wide release gate.

Phase 108 remains open; QA-01/QA-02 partial, SAFE-06 open. Phase 97.10/97.8 and earlier human/provider UAT remain pending.
