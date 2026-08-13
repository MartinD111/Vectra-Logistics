# Phase 56: Project-Based Program Catalogue - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Mini programe preurediti po projektih, z jasnimi template metadata in lifecycle statusom.
</domain>

<decisions>
## Implementation Decisions

### Template Storage
- **D-01:** Templates vs Instances: Flag in same table (`is_template=true`) — simpler queries, single schema.

### Project Types
- **D-02:** Project Types are defined as Static enums/constants — easier to build specific UI/logic around them.

### Lifecycle Permissions
- **D-03:** Program approvals and archiving can be done by Only Project Owner and Admins.

### UI Presentation
- **D-04:** The program catalogue UI uses Drill-down navigation: Pick a project type first (e.g. tile grid), then see applicable programs.

### Program Metadata
- **D-05:** Keep it lean for MVP: Just Input/Output schemas and purpose. No SLA or cost tracking for now.

### Versioning
- **D-06:** When AI updates a blueprint for a draft program, it should Overwrite the draft (simpler, history can be tracked via AI chat).

### Coming Soon UI
- **D-07:** Show unreleased project types or templates Grayed out with a "Coming Soon" badge — shows the vision while preventing clicks.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Definitions
- `.planning/PROJECT.md`
- `.planning/REQUIREMENTS.md`

</canonical_refs>

<code_context>
## Existing Code Insights

- `WorkspaceBlockRegistry`: Shared registry for Project Pages and Mini Programs.
- `Records/Views API`: Persisted collection hierarchy.

</code_context>

<specifics>
## Specific Ideas

- None

</specifics>

<deferred>
## Deferred Ideas

- Advanced metadata (SLA, expected duration, cost tracking).
- Deep version history for blueprints in the DB.

</deferred>

---

*Phase: 56-project-based-program-catalogue*
*Context gathered: 2026-08-13*
