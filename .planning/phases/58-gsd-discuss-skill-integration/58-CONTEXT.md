# Phase 58: GSD Discuss Skill Integration - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

V Vectro vključiti GSD `discuss` kot strukturiran discovery korak. AI iz briefa in prilog sestavi vprašanja z največjim vplivom na rezultat, odločitve pa se shranijo kot strojno berljiv projektni kontekst za planiranje.
</domain>

<decisions>
## Implementation Decisions

### Question Generation & Prioritization Strategy
- **D-01:** Adaptive batches of 2-4 high-impact questions with pre-selected recommended defaults based on intake brief.
- **D-02:** Focus strictly on high-impact architectural & scope decisions (e.g. data boundaries, permissions, workflows); auto-decide minor UX details with AI discretion.

### User Interaction & Review Flow
- **D-03:** Interactive decision cards with selectable option pills + recommended badges + custom text write-in box.
- **D-04:** Final review summary screen showing all decisions, canonical refs, and AI discretion items with a 'Confirm & Proceed to Plan' button.
- **D-05:** Flow Integration: The Discuss wizard blends sequentially with Phase 57's Intake Review. Users first review intake data, click 'Approve & Proceed to Discuss', then answer Discuss questions.

### Context Persistence & Data Model
- **D-06:** Store output as a structured JSON object in a dedicated Project Context record in the DB (Records/Views hierarchy) + mirror as markdown/text for AI prompts.
- **D-07:** Standard GSD Context Schema (`<domain>`, `<decisions>`, `<canonical_refs>`, `<code_context>`, `<specifics>`, `<deferred>`).
- **D-08:** Context Editing UX: Allow updating context at any time via a structured form / raw text rather than re-running the interactive AI wizard, keeping tweaks fast without AI roundtrips.

### Workflow & Handoff Integration
- **D-09:** Fast-track path: If intake extraction has high confidence, allow a 'Skip directly to Plan' option.
- **D-10:** System Prompt Injection: Pass the context to Phase 59 (Plan & Blueprint generation) as rendered Markdown matching the standard GSD Context Schema (consistent with how agents read context files today).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project & System Specs
- `.planning/PROJECT.md` — Product vision and operating model core definitions.
- `.planning/REQUIREMENTS.md` — Phase 58 criteria and overall product requirements.
- `.planning/ROADMAP.md` — Milestone breakdown and phase dependencies.
- `.planning/phases/57-ai-intake-attachment-understanding/57-CONTEXT.md` — Upstream intake & attachment understanding decisions.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `WorkspaceBlockRegistry`: Shared registry for Project Pages and Mini Programs.
- `Records/Views API`: Database collection hierarchy used to persist project context records.

### Established Patterns
- Component architecture in `apps/workspaces/src/components/miniProgram/`: Dynamic block rendering and AI authoring patterns.

</code_context>

<specifics>
## Specific Ideas

- None (Moved fast-track path to D-09).

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope.

</deferred>

---

*Phase: 58-gsd-discuss-skill-integration*
*Context gathered: 2026-08-13*
