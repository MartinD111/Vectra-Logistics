---
version: 1.0
status: "completed"
dependencies: []
autonomous: true
files_modified:
  - apps/api/src/domains/ltl/ltl.e2e.test.ts
  - apps/api/scripts/benchmark-ltl.ts
  - apps/api/package.json
  - docs/LTL-CONSOLIDATION-PLAYBOOK.md
  - apps/workspaces/src/components/ltl/LtlPlaybookDrawer.tsx
  - apps/workspaces/src/app/(routes)/dispatch/page.tsx
---

# Phase 78: LTL End-to-End Verification, Benchmarks & Playbook

## Goal
Verify the full LTL optimization pipeline end-to-end, execute algorithm performance benchmarks, and publish dispatcher operational guidance.

## Requirements
- **LTL-11**: Automated integration test suite validating full lifecycle (unassigned partials -> engine scan/bundling -> credit check -> load creation). Performance benchmarks verify engine latency < 1.5s for 50 shipments.
- **LTL-12**: Complete operational runbook published and accessible by dispatchers within the UI.

## Decisions
- **D-01**: E2E Tests use native `node:test` framework, hitting actual HTTP API and Python backend.
- **D-02**: Benchmark is isolated into an NPM script (`npm run benchmark:ltl`) in `apps/api` instead of polluting the standard test suite.
- **D-03**: Playbook lives in a markdown file in `docs/` and is also hardcoded/embedded in a React Drawer component `LtlPlaybookDrawer.tsx` for easy access by dispatchers in the Workspaces App.

---

## Tasks

<task>
  <id>78-01-01</id>
  <title>Create Playbook documentation file</title>
  <description>Write the operational playbook for dispatchers.</description>
  <wave>1</wave>
  <read_first>
    - .planning/ROADMAP.md
  </read_first>
  <action>
    Create `docs/LTL-CONSOLIDATION-PLAYBOOK.md`.
    Add sections for:
    1. Overview of LTL Match/Bundle features.
    2. Capacity constraints (Weight, Pallets, Volume).
    3. How to resolve Credit Risk semaphore blocks.
    4. Operational procedures for committing detours to active loads.
  </action>
</task>

<task>
  <id>78-01-02</id>
  <title>Implement Playbook UI Drawer</title>
  <description>Embed playbook content into a drawer component accessible from the Dispatch screen.</description>
  <wave>1</wave>
  <read_first>
    - docs/LTL-CONSOLIDATION-PLAYBOOK.md
    - apps/workspaces/src/app/(routes)/dispatch/page.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/ltl/LtlPlaybookDrawer.tsx` that displays the operational playbook using UI components (Sheet or standard Drawer based on `@vectra/ui`). Add a button in `apps/workspaces/src/app/(routes)/dispatch/page.tsx` to toggle this drawer.
  </action>
</task>

<task>
  <id>78-02-01</id>
  <title>Create E2E Integration Test Suite</title>
  <description>Create end-to-end test validating the complete LTL lifecycle across Node API and Python Engine.</description>
  <wave>2</wave>
  <read_first>
    - apps/api/src/domains/ltl/ltl.routes.ts
    - services/matching-engine/main.py
  </read_first>
  <action>
    Create `apps/api/src/domains/ltl/ltl.e2e.test.ts`. Use `node:test` and `node:assert/strict`.
    1. Test setup must insert mock `collection_records` into the DB.
    2. Invoke POST `/api/v1/ltl/scan`.
    3. Assert suggestions are returned.
    4. Apply suggestion via POST `/api/v1/ltl/suggestions/:id/apply`.
    5. Verify Load/Stop records are mutated correctly.
    6. Include a test verifying 403 Forbidden on credit check failures.
  </action>
</task>

<task>
  <id>78-02-02</id>
  <title>Create Benchmark Script</title>
  <description>Implement a standalone benchmarking script to verify engine latency.</description>
  <wave>2</wave>
  <read_first>
    - apps/api/package.json
  </read_first>
  <action>
    Create `apps/api/scripts/benchmark-ltl.ts`.
    1. Generate 50 unassigned mock shipments and 10 mock active routes.
    2. Start timer `performance.now()`.
    3. Make batch API request to matching engine `/ltl-match` (or through node API if testing both).
    4. Stop timer.
    5. Assert `latency < 1.5s` or just print out the results in red/green.
    Modify `apps/api/package.json` to include `"benchmark:ltl": "ts-node scripts/benchmark-ltl.ts"`.
  </action>
</task>
