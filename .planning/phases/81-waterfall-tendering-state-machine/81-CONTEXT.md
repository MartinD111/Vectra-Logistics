# Phase 81: Waterfall Tendering State Machine - Context

**Gathered:** 2026-09-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Orchestrate sequential load offers to ranked carriers with automated timeouts using BullMQ delayed jobs. (Backend orchestration).

</domain>

<decisions>
## Implementation Decisions

### State Persistence
- **D-01:** New `load_tenders` table to track history of each offer (who, when, status). Best for auditability and the control tower dashboard.

### Timeout Configuration
- **D-02:** Configurable per carrier based on their profile.

### Exhaustion Fallback
- **D-03:** Route to dispatcher manual review queue. Aligns with Phase 80 logic for low margin loads.

### Race Conditions
- **D-04:** DB transaction with strict state check (`UPDATE ... WHERE status = 'offered'`). Best for PostgreSQL-backed systems.

### the agent's Discretion
None

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Architecture & Rules
- `.planning/PROJECT.md` — Project context and rules
- `.planning/REQUIREMENTS.md` — Project requirements

### Codebase Context
- `apps/api/src/workers/` — Existing BullMQ queue workers pattern

</canonical_refs>

<code_context>
## Existing Code Insights

### Established Patterns
- BullMQ-backed async job processing in `apps/api/src/workers/`
- Express/PostgreSQL for orchestration and automations
- Strict HTTP 403 blocks for credit limits

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 81-waterfall-tendering-state-machine*
*Context gathered: 2026-09-27*
