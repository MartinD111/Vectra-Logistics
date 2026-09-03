# Phase 59: GSD Plan Skill & Program Blueprint - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Iz potrjenega projektnih konteksta (iz izvedenega GSD `discuss` koraka ali neposredno potrjenega vnosnega briefa) izdelati preverljiv plan in mini-program blueprint z odobritvenimi točkami. AI generira strukturiran plan z vnosno/izhodnimi pogodbami, verifikacijskimi točkami in zunanjimi tveganji, uporabnik pa ga lahko pregleda, uredi ter potrdi pred izvedbo.
</domain>

<decisions>
## Implementation Decisions

### Plan & Blueprint Generation Strategy
- **D-01:** Plan Generator Prompt accepts confirmed project context (from Phase 58's `saveProjectContext`), user brief, and extracted decisions. It outputs a JSON payload containing phases, steps, I/O contracts, verification checkpoints, target metrics, and a `MiniProgramConfig` blueprint.
- **D-02:** Blueprint Construction uses `buildBlockCatalogue()` and `parseGeneratedConfig()` from `generator.ts` to ensure only valid block kinds from `BLOCK_REGISTRY` are instantiated and validated.

### Human Approval & Risk Flagging
- **D-03:** AI automatically flags steps containing external side effects (e.g. email sending, API calls, financial/deletion actions, unverified data transformations) with `requiresHumanApproval: true` and an explicit `approvalReason`.
- **D-04:** Human Approval Flags are visually highlighted in the UI with a prominent warning badge and can be toggled by the user during review.

### User Review & Approval Flow
- **D-05:** Interactive `PlanReviewWizard` component allowing users to:
  - Inspect execution phases, steps, input/output contracts, and verification checkpoints.
  - Review human approval flags and toggle approval requirements for specific steps.
  - Preview and customize the mini-program blueprint blocks.
  - Perform edits on step text or contracts directly in the wizard.
  - Click "Approve Plan & Blueprint" to lock the plan into `'approved'` status.

### Context Persistence & API Integration
- **D-06:** Store output as a structured `ProjectPlan` record using `saveProjectPlan` API, linked to the `projectId` and referenced by downstream execution (Phase 60).
- **D-07:** Standard Plan Schema (`{ projectId, status: 'draft' | 'approved', phases: [...], blueprint: MiniProgramConfig, humanApprovalRequired: boolean }`).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & System Specs
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Phase 59 criteria (AI-06, AI-07, PROG-04).
- `.planning/ROADMAP.md` — Milestone breakdown and phase dependencies.
- `.planning/phases/58-gsd-discuss-skill-integration/58-CONTEXT.md` — Upstream GSD discuss integration decisions.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/lib/miniProgram/generator.ts`: `parseGeneratedConfig`, `buildBlockCatalogue`, `buildSystemPrompt` for generating and parsing valid mini program configs.
- `apps/workspaces/src/lib/miniProgram/blocks.ts`: `BLOCK_REGISTRY`, `MiniProgramConfig`, `BlockKind`.
- `apps/workspaces/src/lib/api/records.api.ts`: API client for saving project context and collection records.

### Established Patterns
- Intake flow UI in `apps/workspaces/src/components/intake/`: `ContextReviewSummary.tsx`, `DiscussWizard.tsx`, `IntakeReviewScreen.tsx`.

</code_context>

<specifics>
## Specific Ideas

- Integration CTA in `ContextReviewSummary.tsx`: When context is confirmed, navigate or transition directly to `PlanReviewWizard`.

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope.

</deferred>

---

*Phase: 59-gsd-plan-skill-program-blueprint*
*Context gathered: 2026-08-13*
