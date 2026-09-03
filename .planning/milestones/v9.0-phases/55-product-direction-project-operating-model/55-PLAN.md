---
wave: 1
depends_on: []
files_modified:
  - database/migrations/039_project_operating_model.sql
  - apps/api/src/domains/projects/projects.types.ts
  - apps/api/src/domains/projects/projects.repository.ts
autonomous: true
---

# Phase 55: Product Direction & Project Operating Model - Plan

## Requirements Covered
- **PROD-01:** Customer input → AI discovery → plan → mini program → result → dashboard flow support.
- **PROD-02:** Project, Program, Run, Result, Metric terminology setup.
- **PROD-03:** Pilot projects have owner, status, goal.

## Tasks

```xml
<task>
  <action>
    Create a new migration file `database/migrations/039_project_operating_model.sql`.
    Add `status` (TEXT DEFAULT 'draft') and `owner_id` (UUID REFERENCES users(id)) to `projects` table.
    Create `program_runs` table with fields: `id` (UUID PRIMARY KEY DEFAULT gen_random_uuid()), `program_id` (UUID NOT NULL REFERENCES programs(id) ON DELETE CASCADE), `project_id` (UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE), `status` (TEXT NOT NULL), `input_data` (JSONB), `output_data` (JSONB), `error_details` (JSONB), `started_at` (TIMESTAMPTZ), `completed_at` (TIMESTAMPTZ), `created_by` (UUID REFERENCES users(id)), `created_at` (TIMESTAMPTZ DEFAULT NOW()).
    Create `project_metrics` table with fields: `id` (UUID PRIMARY KEY DEFAULT gen_random_uuid()), `project_id` (UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE), `name` (TEXT NOT NULL), `value` (JSONB NOT NULL), `source` (TEXT NOT NULL), `program_run_id` (UUID REFERENCES program_runs(id)), `recorded_at` (TIMESTAMPTZ DEFAULT NOW()), `recorded_by` (UUID REFERENCES users(id)).
  </action>
  <read_first>
    - database/migrations/038_logistics_records.sql
  </read_first>
  <acceptance_criteria>
    - `039_project_operating_model.sql` exists and has `CREATE TABLE IF NOT EXISTS program_runs`
    - `039_project_operating_model.sql` has `ALTER TABLE projects ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'draft'`
  </acceptance_criteria>
</task>

<task>
  <action>
    Update `apps/api/src/domains/projects/projects.types.ts` to include the new fields on `Project` interface (`status: string;` and `owner_id: string | null;`).
    Export new interfaces `ProgramRun` and `ProjectMetric` matching the database schema.
    Export `ProgramRunInsert` and `ProjectMetricInsert` for inserts.
  </action>
  <read_first>
    - apps/api/src/domains/projects/projects.types.ts
  </read_first>
  <acceptance_criteria>
    - `projects.types.ts` exports `interface ProgramRun` containing `status: string;`
    - `projects.types.ts` exports `interface ProjectMetric` containing `value: unknown;`
  </acceptance_criteria>
</task>

<task>
  <action>
    Update `apps/api/src/domains/projects/projects.repository.ts` to add methods:
    `createProgramRun(run: ProgramRunInsert): Promise<ProgramRun>`
    `updateProgramRun(id: string, updates: Partial<ProgramRun>): Promise<ProgramRun>`
    `getProgramRuns(projectId: string): Promise<ProgramRun[]>`
    `createProjectMetric(metric: ProjectMetricInsert): Promise<ProjectMetric>`
    `getProjectMetrics(projectId: string): Promise<ProjectMetric[]>`
  </action>
  <read_first>
    - apps/api/src/domains/projects/projects.repository.ts
  </read_first>
  <acceptance_criteria>
    - `projects.repository.ts` contains `async createProgramRun`
    - `projects.repository.ts` contains `async getProjectMetrics`
  </acceptance_criteria>
</task>
```

## Verification
- Verify TS compiler passes with `npx tsc --noEmit` in `apps/api`
- Verify DB migrations run successfully
