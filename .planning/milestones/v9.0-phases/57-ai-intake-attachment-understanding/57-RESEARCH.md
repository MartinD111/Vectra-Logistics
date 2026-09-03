# Phase 57: AI Intake & Attachment Understanding - Research

## Context
This phase builds the frontend and backend infrastructure for AI-driven project intake. It relies heavily on file processing (Excel/CSV via `xlsx`), text extraction, and integration with the existing `@google/generative-ai` service in `apps/api/src`.

## Key Dependencies and Patterns
1. **File Uploads (Multer):** The backend API uses `multer` for handling multipart/form-data. Existing patterns in `documentsRoutes.ts` and `workspace.routes.ts` should be reused for the intake API, configuring a disk storage or memory storage limits (e.g. 10MB limit).
2. **AI Provider Seam:** The Node API already uses `@google/generative-ai`. For structured data extraction from text, the backend will need to use Gemini's structured output (JSON schema) capabilities to guarantee reliable fields for the intake review UI.
3. **Excel Processing:** `apps/workspaces/src/components/workspaces/ExcelAutomationTool.tsx` uses the `xlsx` library on the client-side to parse sheets. For the intake flow, Excel files could be parsed on the client (like in `ExcelAutomationTool.tsx`) and sent to the backend as JSON, or parsed on the backend. Given the D-03 decision (Prioritize Excel/CSV structural parsing first), parsing on the client using `xlsx` and sending JSON to the AI is more robust and aligns with existing code.
4. **UI Components:** The frontend requires an interactive review screen (D-07), visual indicators for uncertainty (D-05), and an inline citation viewer (D-06). Reusing components from `@vectra/ui` where possible.

## Technical Approach
1. **Intake API (`apps/api/src/domains/intake/`)**:
   - `intake.routes.ts`: `POST /api/v1/intake/analyze` with `multer` for parsing raw files or accepting pre-parsed JSON from the client.
   - `intake.service.ts`: Orchestrates the call to the AI service, passing the intake text, parsed CSV/Excel data, and extracting structured fields and confidence scores.
2. **Frontend UI (`apps/workspaces/src/components/intake/`)**:
   - `IntakeChatBox.tsx`: Unified chat/text box with file attachment upload.
   - `IntakeReviewScreen.tsx`: Renders the structured output from the API, allowing the user to edit fields (D-08) and highlighting uncertain fields with warnings (D-05).
   - `SourceCitationViewer.tsx`: Side-by-side document viewer for citations.
3. **Data Model**:
   - The AI output needs to include a schema like: `{ extracted_data: any, confidence_scores: Record<string, number>, citations: Record<string, string> }`.
   
## Validation Architecture
- **Unit Tests**: `intake.service.test.ts` to mock the AI provider and ensure structural parsing and confidence scores are handled correctly.
- **Integration Tests**: File upload route handling large payloads or unsupported formats (D-04 fallback).
- **UI Tests**: Verify the warning icons appear for low-confidence fields.

## Risks & Mitigations
- **Context Limit Exceeded:** Large Excel files converted to JSON could exceed the AI's context window. **Mitigation:** Only send the first N rows or aggregate the structure if it's purely structural parsing, or chunk the data.
- **Hallucinations:** AI inventing data instead of extracting. **Mitigation:** Strict system prompt to only use provided attachments and return low confidence if unsure.

## RESEARCH COMPLETE
