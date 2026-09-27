# Phase 78: LTL End-to-End Verification, Benchmarks & Playbook - Research

## 1. Domain Investigation & E2E Testing Strategy
- The current backend test suite utilizes the native `node:test` module and `node:assert/strict`.
- End-to-end integration tests must span the Node.js API (`apps/api`) and the Python Matching Engine (`services/matching-engine`).
- E2E tests should be placed in `apps/api/src/domains/ltl/ltl.e2e.test.ts`. This file will execute the entire lifecycle:
  1. Setup mock `collection_records` for unassigned partials and active routes.
  2. Invoke `/api/v1/ltl/scan` and `/api/v1/ltl/bundle` API endpoints.
  3. Wait for the Matching Engine to return suggestions.
  4. Ensure credit limits are enforced (403 Forbidden for bad clients).
  5. Apply the bundle/suggestion to mutate the `Loads` and `Stops` records.
- Testing requires the API and Python Matching Engine to be running (e.g. locally or via Docker). The test will use `fetch` or the internal `apiFetch` wrapper.

## 2. Benchmarking Strategy
- Based on `78-CONTEXT.md`, we will create a dedicated benchmarking script instead of polluting standard CI suites.
- Script location: `apps/api/src/scripts/benchmark-ltl.ts`.
- The script will generate 50 mock shipments and perform a batch scan against active capacities, measuring the round-trip latency to the Matching Engine.
- We will add an NPM script to `apps/api/package.json`: `"benchmark:ltl": "ts-node src/scripts/benchmark-ltl.ts"`.
- It will verify the constraint: **< 1.5s for 50 shipments**.

## 3. Playbook Integration in UI
- The user-facing playbook will be stored at `docs/LTL-CONSOLIDATION-PLAYBOOK.md`.
- No `react-markdown` library was found in `apps/workspaces/package.json`. As instructed by context, we should hardcode the essential playbook sections into a React component since a renderer isn't readily available.
- We will create an interactive drawer component `apps/workspaces/src/components/ltl/LtlPlaybookDrawer.tsx` to display instructions, heuristics, and operational runbook directly within the Dispatch Hub.

## 4. Dependencies & Integrations
- `apps/api/src/domains/ltl/ltl.routes.ts`: Needs to be the entry point for E2E HTTP requests.
- `apps/api/src/domains/ltl/ltl.controller.ts` & `ltl.service.ts`: Backend orchestrators for matching logic.
- `services/matching-engine/main.py`: Exposes `/ltl-match` and `/ltl-bundle`.
- `node:test`: To be used for all test suites.
