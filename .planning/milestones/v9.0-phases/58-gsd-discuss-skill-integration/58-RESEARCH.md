# Phase 58: GSD Discuss Skill Integration - Research

## Existing Patterns & Components
- **Intake Flow (Phase 57):** The `IntakeChatBox` and `IntakeReviewScreen` handle the initial gathering. Phase 58 will transition from `IntakeReviewScreen` into the new Discuss UI.
- **AI Completion:** The `useAiComplete` hook in `apps/workspaces/src/lib/hooks/useAi.ts` is the standard way to call LLMs in the frontend. We will use this to generate discovery questions (Area 1).
- **Data Persistence:** Project Contexts should be saved as JSON using the `Records/Views API`. We need a dedicated schema for the Project Context, likely stored within the `props` or `body` of a Project record or a dedicated Context record.
- **UI Components needed:**
  - `DiscussWizard` / `DiscussCard` — renders the adaptive batch of questions.
  - `ContextReviewSummary` — displays the final summary of decisions before planning (Phase 59).

## Technical Requirements for Planning
1. **API / Storage Setup:** We need a way to store the output of the Discuss step. A new `ProjectContext` type or extending `Program` / `Project` type in the records API to hold the `context` JSON.
2. **AI Question Generator:** A new prompt builder function in the frontend (e.g. `lib/intake/discussGenerator.ts`) that takes the intake brief and returns a structured JSON array of questions, with recommended defaults.
3. **UI Implementation:** 
   - An interactive question UI that supports option pills, recommended badges, and custom text.
   - A summary UI that displays `<domain>`, `<decisions>`, `<canonical_refs>`, etc.
4. **Handoff:** The "Skip directly to Plan" or "Confirm & Proceed to Plan" actions need to emit an event or state change that Phase 59 (Plan) can catch.

## Validation Architecture
- **Unit Tests:** `discussGenerator.test.ts` to mock AI responses and ensure it handles invalid JSON gracefully.
- **Integration Tests:** Ensure `IntakeReviewScreen` properly hands off to `DiscussWizard`.
- **E2E / UAT:** 
  1. Submit intake.
  2. Answer discuss questions (select some options, write one custom).
  3. Verify the final context is persisted to the DB and matches the schema.
