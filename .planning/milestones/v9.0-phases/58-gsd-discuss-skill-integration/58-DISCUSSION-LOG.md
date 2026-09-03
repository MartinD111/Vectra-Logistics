# Phase 58: GSD Discuss Skill Integration - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-13
**Phase:** 58-gsd-discuss-skill-integration
**Areas discussed:** Question Generation Strategy, User Confirmation & Interaction Flow, Context Persistence & Data Model, Workflow & Handoff Integration

---

## Question Generation Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Adaptive batches (2-4 Qs with recommended defaults) | High-impact questions presented in small batches with recommended defaults | ✓ |
| Single question at a time | Adaptive 1-by-1 conversational sequence | |
| Full survey form | All questions generated and presented at once | |

**User's choice:** Adaptive batches of 2-4 high-impact questions with pre-selected recommended defaults based on intake brief.

---

## User Confirmation & Interaction Flow

| Option | Description | Selected |
|--------|-------------|----------|
| Interactive decision cards | Selectable option pills + recommended badges + custom text write-in box | ✓ |
| Pure chat input | Conversational interface with inline buttons | |
| Accordion wizard step form | Categorized form sections | |

**User's choice:** Interactive decision cards with selectable option pills + recommended badges + custom text write-in box.
**Review step:** Final review summary screen showing all decisions, canonical refs, and AI discretion items with a 'Confirm & Proceed to Plan' button.

---

## Context Persistence & Data Model

| Option | Description | Selected |
|--------|-------------|----------|
| DB JSON + Markdown mirror | Stored in DB Records/Views hierarchy as JSON and mirrored as markdown for prompts | ✓ |
| DB JSON only | Stored strictly as JSON payload | |
| Block metadata only | Stored as block metadata markdown | |

**User's choice:** Store as a structured JSON object in a dedicated Project Context record in the DB (Records/Views hierarchy) + mirror as markdown/text for AI prompts.
**Schema:** Standard GSD Context Schema (`<domain>`, `<decisions>`, `<canonical_refs>`, `<code_context>`, `<specifics>`, `<deferred>`).
**Updates:** Allow updating context at any time by revisiting the review summary screen or re-triggering discuss; updates overwrite draft context.

---

## Workflow & Handoff Integration

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-transition with Skip option | Auto-transition from Intake to Discuss review/question screen, with a 'Skip directly to Plan' option | ✓ |
| Manual click required | Require explicit click on 'Start Discovery' button | |

**User's choice:** Auto-transition from Intake to Discuss review/question screen, with a 'Skip directly to Plan' option if the brief is already complete.
**Handoff to Plan:** Pass the full structured JSON context directly as the primary system prompt payload to Phase 59 (Plan & Blueprint generation).

---

## AI Discretion

- Minor UI/UX details not impacting core scope or data architecture are handled automatically via AI discretion.
