# Phase 57: AI Intake & Attachment Understanding - Context

**Gathered:** 2026-08-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Customer input + attachments → AI discovery → plan. AI processing of text/structured input and attachments to extract data and show sources with confidence levels.
</domain>

<decisions>
## Implementation Decisions

### Intake Submission Format
- **D-01:** Use a unified chat/text box with attachment upload (simpler, feels like ChatGPT).
- **D-02:** Provide 3-4 clickable template starters based on project type to help users get started.

### Attachment Processing
- **D-03:** Prioritize Excel/CSV structural parsing first (better for bulk data like client lists).
- **D-04:** If an attachment is unreadable or unsupported, flag it in the UI and allow the user to manually enter the data or upload a different file.

### Uncertainty & Source UI
- **D-05:** Use visual indicators (e.g. yellow highlight or warning icon) next to uncertain fields.
- **D-06:** Use inline citations that open a side-by-side document viewer showing the exact snippet/row where the AI got its information.

### Human-in-the-loop Review
- **D-07:** Implement an interactive review screen where the user can edit all extracted fields before proceeding to plan creation.
- **D-08:** Provide full editing capabilities for all extracted fields during the review.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase Requirements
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

- PDF/Image OCR and multi-modal support (prioritized Excel/CSV first).
- Tooltips over extracted fields for sources (prioritized side-by-side viewer).

</deferred>

---

*Phase: 57-ai-intake-attachment-understanding*
*Context gathered: 2026-08-13*
