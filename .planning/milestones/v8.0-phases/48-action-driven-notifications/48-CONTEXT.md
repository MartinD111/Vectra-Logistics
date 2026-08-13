# Phase 48: Action-Driven Notifications - Context

**Gathered:** 2026-08-12
**Status:** Ready for planning

<domain>
## Phase Boundary

Dispatch actions emit events for email and workflows (Requirements: NOTIF-01, NOTIF-02).
</domain>

<decisions>
## Implementation Decisions

### Delivery mechanism
- **D-01:** Use Connected Gmail/Outlook via durable actions (Aligns with Phase 42, acts on behalf of dispatcher).

### Notification recipient
- **D-02:** Carrier/Driver (Direct dispatch instructions, standard for logistics).

### the agent's Discretion
- Template format (Plain text vs HTML vs React Email)
- Payload content (Basic status vs full tracking details)

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### General Requirements
- `.planning/REQUIREMENTS.md` — Requirement NOTIF-01 and NOTIF-02

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/connectors/gmail.connector.ts` (Phase 42): Example of connector.
- `apps/api/src/workers/email.worker.ts`: Existing worker.
- Durable outbox and actions enforcement (Phase 35, 36).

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

*Phase: 48-Action-Driven Notifications*
*Context gathered: 2026-08-12*
