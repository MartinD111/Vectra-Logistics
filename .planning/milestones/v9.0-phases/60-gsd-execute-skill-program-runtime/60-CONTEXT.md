# Phase 60: GSD Execute Skill & Program Runtime - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Potrjen mini-program blueprint in plan izvesti v varnem trusted runtime okolju z nadzorom human-in-the-loop, zabeležiti celoten potek (audit trail, logi, statusi, trajanje) ter ob zaključku materializirati končni rezultat (ProgramResult) za projektni dashboard in statistiko.
</domain>

<decisions>
## Implementation Decisions

### Execution Lifecycle & Human-in-the-Loop Approval
- **D-01:** Pause execution at steps flagged with `requiresHumanApproval: true` (e.g., external API calls, email sending, financial or deletion actions).
- **D-02:** Display an interactive `ApprovalGateModal` showing step details, action payload preview, `approvalReason`, and explicit 'Approve & Continue' / 'Reject & Halt' controls.
- **D-03:** Resuming execution immediately processes the step upon approval, or marks run as `'cancelled'` if rejected.

### Run Audit Trail & Real-time Logging
- **D-04:** Persist structured `ProgramRun` records in PostgreSQL DB via Records/Views API with fields: `runId`, `projectId`, `programId`, `status` (`'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled'`), `startedAt`, `endedAt`, `durationMs`, `stepLogs: [...]`, `inputSnapshot`, `outputSnapshot`, `errorMessage`.
- **D-05:** Real-time WebSockets integration: Emit live step execution events (`program:run:step`, `program:run:status`) via `socket.io` for live progress bars, terminal logs, and status updates in the UI.

### Error Handling, Diagnostics & Recovery
- **D-06:** Halt run at failed step and open `RunErrorDiagnosticsModal` displaying step input context, error message, stack trace, and execution state.
- **D-07:** Provide three recovery options:
  - 'Retry Step' — re-evaluate the failed step using updated state/retry parameters.
  - 'Adjust Input Variables & Resume' — modify variables/inputs and continue run.
  - 'Edit Blueprint / Plan' — return to Plan review to adjust block configuration.

### Output Materialization & Result Artifacts
- **D-08:** Upon successful run completion, generate a `ProgramResult` artifact linked to `projectId` and `runId`.
- **D-09:** Result artifact supports auto-saving datasets to Records collections, exporting documents/PDFs (via `docExport.ts` / `fileSaver.ts`), and dataset table previews.
- **D-10:** Expose `ProgramRun` and `ProgramResult` entities with standardized IDs (`runId`, `resultId`) for consumption by Phase 61 (Statistics Data Plane) and Phase 62 (Project Dashboard).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & System Specs
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Phase 60 criteria (AI-08, PROG-05, PROG-06).
- `.planning/ROADMAP.md` — Milestone breakdown and phase dependencies.
- `.planning/phases/58-gsd-discuss-skill-integration/58-CONTEXT.md` — Upstream GSD discuss integration decisions.
- `.planning/phases/59-gsd-plan-skill-program-blueprint/59-CONTEXT.md` — Upstream GSD plan & blueprint decisions.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/lib/miniProgram/runtime.tsx`: Shared reactive mini program runtime engine (`evaluate()`, `emptyRuntimeState()`, `RuntimeProvider`).
- `apps/workspaces/src/lib/miniProgram/blocks.ts`: `Block`, `MiniProgramConfig`, `BlockKind`, `BLOCK_REGISTRY`.
- `apps/workspaces/src/lib/miniProgram/docExport.ts` & `fileSaver.ts`: Document generation and file saving utilities.
- `apps/api/src/core/realtime/`: Socket.io WebSocket event emitter and room management.
- `apps/workspaces/src/lib/api/records.api.ts`: DB API client for storing collections and project context records.

### Established Patterns
- Interactive wizard & modal dialog patterns in `apps/workspaces/src/components/intake/` and `apps/workspaces/src/components/miniProgram/`.

</code_context>

<specifics>
## Specific Ideas

- Execution UI Widget (`ProgramRunnerModal.tsx` / `ProgramRunView.tsx`): Displays step-by-step progress checklist, live streaming logs, approval modal when paused, and final result preview upon completion.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed strictly within phase scope.

</deferred>

---

*Phase: 60-gsd-execute-skill-program-runtime*
*Context gathered: 2026-08-13*
