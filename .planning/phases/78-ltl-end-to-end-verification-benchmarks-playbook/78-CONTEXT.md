# Phase 78: LTL End-to-End Verification, Benchmarks & Playbook - Context

**Gathered:** 2026-09-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Verify the full LTL optimization pipeline end-to-end, execute algorithm performance benchmarks, and publish dispatcher operational guidance (LTL-11, LTL-12).
</domain>

<decisions>
## Implementation Decisions

### E2E Test Boundaries
- **Full Stack Validation:** Integration tests must run the Node API against a live Python Matching Engine instance to ensure true end-to-end algorithmic correctness.

### Benchmark Strategy
- **Standalone Script:** Performance benchmarks (validating < 1.5s latency for 50 shipments) will be executed via a dedicated manual profiling script (e.g., `npm run benchmark:ltl`), rather than failing standard CI test suites on slower machines.

### Playbook Format
- **App Integration:** The operational runbook (`docs/LTL-CONSOLIDATION-PLAYBOOK.md`) should not only exist as a markdown file, but its content must also be embedded into the Dispatch Hub UI (e.g., via a help drawer or modal) for easy dispatcher access.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Core
- `.planning/PROJECT.md` — Core project vision and decisions.
- `.planning/ROADMAP.md` — Phase 78 boundaries and requirements.

### Integration Context
- `apps/api/src/domains/ltl/ltl.routes.ts` — LTL API endpoints to be tested.
- `services/matching-engine/main.py` — Python Matching Engine entry point.
- `apps/workspaces/src/lib/api/ltl.api.ts` — LTL API client for the frontend.

</canonical_refs>

<specifics>
## Specific Ideas

- The E2E tests need to handle spinning up and tearing down the Python microservice or assume a local Docker container is running during testing.
- The UI Help Drawer should parse and render the markdown playbook, or directly hardcode the essential sections if a markdown renderer isn't easily available.

</specifics>

<deferred>
## Deferred Ideas

None — All discussed areas are within Phase 78 scope.

</deferred>
