---
wave: 1
depends_on: []
files_modified:
  - apps/api/src/domains/intake/intake.routes.ts
  - apps/api/src/domains/intake/intake.service.ts
  - apps/api/src/domains/intake/intake.validator.ts
  - apps/workspaces/src/components/intake/IntakeChatBox.tsx
  - apps/workspaces/src/components/intake/IntakeReviewScreen.tsx
  - apps/workspaces/src/components/intake/SourceCitationViewer.tsx
autonomous: true
---

# Phase 57: AI Intake & Attachment Understanding

<requirements>
- PROD-01
- PROG-02
- AI-01
- AI-02
- AI-03
- AI-04
</requirements>

<must_haves>
- A unified chat box for user intake with attachment support.
- File parsing for Excel/CSV data prior to AI submission.
- Integration with Gemini AI to extract structured intake fields.
- Interactive review UI with confidence highlighting and citations.
</must_haves>

## Task 1: Backend Intake Setup (API & Multer)
<read_first>
- apps/api/src/domains/workspace/workspace.routes.ts
- .planning/phases/57-ai-intake-attachment-understanding/57-CONTEXT.md
</read_first>
<action>
1. Create `apps/api/src/domains/intake/intake.routes.ts` with a `multer` disk storage instance for attachments (10MB limit).
2. Define a `POST /api/v1/intake/analyze` endpoint.
3. Validate request structure in `intake.validator.ts` expecting `{ text: string, attachments?: File[] }`.
</action>
<acceptance_criteria>
- `apps/api/src/domains/intake/intake.routes.ts` exists and contains `multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } })`
- `apps/api/src/domains/intake/intake.validator.ts` exists
</acceptance_criteria>

## Task 2: Backend AI Service Integration
<read_first>
- apps/api/src/domains/intake/intake.service.ts
</read_first>
<action>
1. Implement `intake.service.ts` to forward text and parsed attachment content to `@google/generative-ai`.
2. Define structured output schema for the AI response matching: `{ extracted_data: object, confidence_scores: Record<string, number>, citations: Record<string, string> }`.
3. If an attachment is unreadable, throw a specific AppError indicating the file needs manual review (D-04).
</action>
<acceptance_criteria>
- `intake.service.ts` contains `import { GoogleGenerativeAI }`
- AI call utilizes `responseSchema` or equivalent for structured output.
</acceptance_criteria>

## Task 3: Frontend Intake Chat Box
<read_first>
- apps/workspaces/src/components/intake/IntakeChatBox.tsx
- apps/workspaces/src/components/workspaces/ExcelAutomationTool.tsx
</read_first>
<action>
1. Create `IntakeChatBox.tsx` with a unified text area and file upload button (D-01).
2. Add 3-4 clickable template starters (e.g. "Onboard New Client", "Process Invoice") that populate the text box (D-02).
3. If an uploaded file is Excel/CSV, use `xlsx` to extract structural data on the client before sending to the backend (D-03).
</action>
<acceptance_criteria>
- `IntakeChatBox.tsx` imports `* as xlsx from 'xlsx'`
- Contains template buttons and a `<textarea>` for input.
</acceptance_criteria>

## Task 4: Frontend Review & Source UI
<read_first>
- apps/workspaces/src/components/intake/IntakeReviewScreen.tsx
- apps/workspaces/src/components/intake/SourceCitationViewer.tsx
</read_first>
<action>
1. Create `IntakeReviewScreen.tsx` to display extracted fields in editable inputs (D-07, D-08).
2. Apply visual warning indicators (yellow highlight/icon) next to fields where `confidence_scores[field] < 0.8` (D-05).
3. Create `SourceCitationViewer.tsx` to render side-by-side citations when a user clicks on an extracted field's citation link (D-06).
</action>
<acceptance_criteria>
- `IntakeReviewScreen.tsx` contains `<input>` elements for editable fields.
- `SourceCitationViewer.tsx` exists and receives the original document context.
</acceptance_criteria>

## Task 5: [BLOCKING] End-to-End API Registration
<read_first>
- apps/api/src/server.ts
</read_first>
<action>
Register `intake.routes.ts` in `server.ts` under `/api/v1/intake`.
</action>
<acceptance_criteria>
- `server.ts` contains `app.use('/api/v1/intake', intakeRoutes)`
</acceptance_criteria>
