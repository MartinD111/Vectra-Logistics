# Phase 55: Product Direction & Project Operating Model - Research

## Context and Goal
The goal of this phase is to "Zakleniti prvi tržni primer, vrste projektov, lifecycle, ownership in merila uspeha" (Lock in the first market use case, project types, lifecycle, ownership and success criteria). It maps to PROD-01, PROD-02, and PROD-03.

## Existing Models in `projects.types.ts`
- `Project`: Needs `status` (string/enum) and `owner_id` (string).
- `Program`: Existing, but we need runtime records for it.
- `ProjectPage`: Existing Notion-like UI.
- `ProjectStats`: Existing aggregated stats, might need extending.
- `ActivityEventRow`: Existing event spine.

## Required Additions to Schema
To support the project operating model:
1. **Projects Updates:**
   - Add `status` string (default 'draft')
   - Add `owner_id` uuid (FK to users)

2. **Program Runs & Results (PROG-06, PROD-02):**
   - Need a new table `program_runs`.
   - Fields: `id`, `program_id`, `project_id`, `status` (pending, running, success, failed), `input_data` (JSONB), `output_data` (JSONB), `error_details` (JSONB), `started_at`, `completed_at`, `created_by`.

3. **Metrics (STAT-01, STAT-02):**
   - Need a new table `project_metrics`.
   - Fields: `id`, `project_id`, `name`, `value` (numeric or JSON), `source` (manual vs automated), `program_run_id` (nullable), `recorded_at`, `recorded_by`.

## Technical Approaches
- **Migrations:** Need to create a new SQL migration in `database/migrations/` to alter `projects` table and add `program_runs` and `project_metrics` tables.
- **API Types & DTOs:** Update `projects.types.ts` and `apps/api/src/domains/projects/dto/` for validation.
- **Repository Methods:** Add methods for creating and querying runs and metrics.

## Validation Architecture
- Validated via database schema push.
- End-to-end type checks with `tsc`.
- Verify new fields in API payloads.
