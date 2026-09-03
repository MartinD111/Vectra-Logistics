# Phase 55: Product Direction & Project Operating Model - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Defining the Project Operating Model (Project, Program, Run, Result, Metric terminology, lifecycle, and definitions) to form the core of the new Vectra first market product.
</domain>

<decisions>
## Implementation Decisions

### Project Lifecycle & Statuses
- **D-01:** Project progresses through: Draft → Planning → Active → Completed → Archived.

### Project Ownership
- **D-02:** The owner of a Project is a single Workspace User.

### Result Structure
- **D-03:** A "Result" varies by program type (can be JSON, a file, or a DB record).

### Metrics Gathering
- **D-04:** Metrics are gathered through a mix of automated extractions from Runs and manual reporting.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Definitions
- `.planning/PROJECT.md` — Core value and definition of the first market product.
- `.planning/REQUIREMENTS.md` — Active requirements for Phase 55.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `WorkspaceBlockRegistry`: Shared registry for Project Pages and Mini Programs.

### Established Patterns
- `Records/Views API`: Persisted collection hierarchy which can be used to store Projects, Programs, Runs, and Results.
- `durable actions, event outbox`: Workflow MVP elements useful for Program runs and status transitions.

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 55-product-direction-project-operating-model*
*Context gathered: 2026-08-13*
