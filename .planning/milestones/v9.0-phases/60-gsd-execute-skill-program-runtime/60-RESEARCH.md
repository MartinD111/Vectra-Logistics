# Phase 60: GSD Execute Skill & Program Runtime - Research

**Phase:** 60-gsd-execute-skill-program-runtime  
**Gathered:** 2026-08-13  
**Status:** Complete  

## Executive Summary

Phase 60 implements the execution runtime engine for GSD-generated mini programs, turning confirmed blueprints from Phase 59 into executed runs with complete audit trails, human-in-the-loop approval gates, error recovery options, and materialized result artifacts.

The backend infrastructure for tracking program execution (`program_runs` and `project_metrics` tables) was laid in migration `039_project_operating_model.sql` and `projects.repository.ts`. This phase extends the API surface with HTTP endpoints and WebSocket events, connects the frontend `evaluate()` reactive engine (`runtime.tsx`) to step execution, and provides human-in-the-loop approval and error diagnostic UI components.

## Architecture & Existing Patterns

### 1. Trusted Evaluation Engine (`apps/workspaces/src/lib/miniProgram/runtime.tsx`)
- Pure function `evaluate(blocks, state)` folds dataset through blocks (`file-input`, `columns`, `transform`, `code`, `plugin`, `output`, `form`, `display`).
- State managed by `RuntimeState` (`inputs`, `vars`, `records`, `pluginOutputs`).
- For step-by-step execution, each block is evaluated sequentially.

### 2. Database Schema & Persistence (`database/migrations/039_project_operating_model.sql`)
- `program_runs` table:
  - `id`: UUID (PK)
  - `program_id`: UUID (FK to programs)
  - `project_id`: UUID (FK to projects)
  - `status`: TEXT (`'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled'`)
  - `input_data`: JSONB
  - `output_data`: JSONB
  - `error_details`: JSONB
  - `started_at` / `completed_at`: TIMESTAMPTZ
  - `created_by`: UUID (FK to users)
- `project_metrics` table:
  - `id`, `project_id`, `name`, `value` (JSONB), `source`, `program_run_id`, `recorded_at`, `recorded_by`.

### 3. API Domain Layer (`apps/api/src/domains/projects/`)
- `projects.repository.ts` already has:
  - `createProgramRun(run: ProgramRunInsert)`
  - `updateProgramRun(id: string, updates: Partial<ProgramRun>)`
  - `getProgramRuns(projectId: string)`
  - `createProjectMetric(metric: ProjectMetricInsert)`
  - `getProjectMetrics(projectId: string)`
- Service (`projects.service.ts`), Controller (`projects.controller.ts`), and Routes (`projects.routes.ts`) need to expose these methods via `/api/v1/projects/:projectId/runs`.

### 4. Realtime Event Spine (`apps/api/src/core/realtime/`)
- `bus.emitToRoom(\`project:${projectId}\`, eventName, payload)` streams execution logs and status updates over WebSocket.

## Key Design Patterns & Implementation Strategy

### Pattern 1: Step-by-Step Runner & Human-in-the-Loop Gate
- Execution advances block-by-block.
- If a block/step has `requiresHumanApproval: true` or belongs to a flagged action:
  - Execution state switches to `awaiting_approval`.
  - `ApprovalGateModal` is displayed showing action description, target payload, approval reason, and 'Approve & Continue' / 'Reject & Halt' buttons.
  - Upon user consent, execution resumes to completion; if rejected, status updates to `'cancelled'`.

### Pattern 2: Diagnostic Error Recovery
- When an execution step throws an error:
  - State switches to `failed` at the current step index.
  - `RunErrorDiagnosticsModal` opens with:
    - Step index and name
    - Input dataset snapshot
    - Error message & stack trace
    - Recovery actions: 'Retry Step', 'Adjust Input Variables & Resume', 'Edit Blueprint'.

### Pattern 3: Result Materialization & Dashboard Connection
- Upon successful execution:
  - `output_data` snapshot is saved to `program_runs`.
  - A `ProjectMetric` or `ProgramResult` is created recording execution success, duration, and output row count.
  - Output dataset can be auto-saved to Records collection or exported via `docExport.ts` / `fileSaver.ts`.

## Verification Strategy

1. **Backend Integration Tests:** `projects.service.test.ts` verifying run creation, status updates, run listing, and metric recording.
2. **Frontend Component Tests / Type Checks:** `npm run build` in `apps/workspaces` confirming typescript correctness of `ProgramRunnerModal`, `ApprovalGateModal`, `RunErrorDiagnosticsModal`, and `projects.api.ts`.
3. **End-to-End Flow:** Blueprint approval in `PlanReviewWizard` launching execution, stepping through blocks, triggering approval gate, saving run logs, and displaying output results.
