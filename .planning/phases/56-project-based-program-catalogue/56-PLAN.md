---
wave: 1
depends_on: []
files_modified:
  - database/migrations/040_program_templates.sql
  - apps/api/src/domains/projects/projects.types.ts
  - apps/api/src/domains/projects/dto/program.dto.ts
  - apps/api/src/domains/projects/projects.service.ts
autonomous: true
---

# Phase 56: Project-Based Program Catalogue - Plan

## Objective
Reorganize mini programs by project type, define clear lifecycle statuses, and add template metadata per PROG-01, PROG-02, and PROG-03.

## Requirements Covered
- **PROG-01**: Mini programs organized by project types.
- **PROG-02**: Program catalogue supports purpose, inputs, outputs, owner, and status.
- **PROG-03**: Starter, AI-generated, and marketplace templates share the same registry.

## Verification Criteria
- [ ] Migration `040_program_templates.sql` is committed and runnable without errors.
- [ ] `projects.types.ts` contains `ProjectType` enum and `is_template` property on `Program`.
- [ ] Program lifecycle transitions to 'approved' enforce that only Project Owners and Admins can perform the action.

## Tasks

### Task 1: Database Migration for Templates and Project Types
```xml
<task>
  <read_first>
    - database/migrations/039_project_operating_model.sql
    - database/migrations/004_projects_and_programs.sql
  </read_first>
  <action>
    Create a new SQL migration file `database/migrations/040_program_templates.sql`.
    Add the following SQL to the file:
    ```sql
    -- Migration: Program Templates and Project Types (Phase 56)
    -- Apply after 039. Idempotent.

    CREATE EXTENSION IF NOT EXISTS "pgcrypto";

    -- 1. Add is_template to programs table
    ALTER TABLE programs ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT false;

    -- 2. Add type to projects table (to categorize projects)
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'generic';

    CREATE INDEX IF NOT EXISTS programs_is_template_idx ON programs (is_template);
    CREATE INDEX IF NOT EXISTS projects_type_idx ON projects (type);
    ```
  </action>
  <acceptance_criteria>
    - File `database/migrations/040_program_templates.sql` exists.
    - File contains `ALTER TABLE programs ADD COLUMN IF NOT EXISTS is_template`.
  </acceptance_criteria>
</task>
```

### Task 2: Update Types and DTOs
```xml
<task>
  <read_first>
    - apps/api/src/domains/projects/projects.types.ts
    - apps/api/src/domains/projects/dto/program.dto.ts
  </read_first>
  <action>
    Modify `apps/api/src/domains/projects/projects.types.ts`:
    1. Define `export type ProjectType = 'generic' | 'logistics' | 'ltl';`
    2. Add `type: ProjectType;` to `Project` interface.
    3. Add `is_template: boolean;` to `Program` interface.
    4. Note that `config: Record<string, unknown>` in `Program` will hold `input_schema`, `output_schema`, and `purpose` as agreed in context.

    Modify `apps/api/src/domains/projects/dto/program.dto.ts`:
    1. Update Zod schema to include `is_template: z.boolean().default(false)`.
    2. Add validation in Zod for `config` to optionally contain `input_schema`, `output_schema`, and `purpose`.
  </action>
  <acceptance_criteria>
    - `grep -q "is_template: boolean" apps/api/src/domains/projects/projects.types.ts` exits 0.
    - `grep -q "is_template: z.boolean" apps/api/src/domains/projects/dto/program.dto.ts` exits 0.
  </acceptance_criteria>
</task>
```

### Task 3: Enforce Lifecycle Permissions
```xml
<task>
  <read_first>
    - apps/api/src/domains/projects/projects.service.ts
  </read_first>
  <action>
    Modify `apps/api/src/domains/projects/projects.service.ts`:
    Find the method that handles Program updates (e.g., `updateProgram`).
    Add authorization logic to restrict transitions to `status = 'approved'` or `status = 'archived'`:
    - Fetch the associated project's `owner_id`.
    - Check if the acting user is an admin or matches the `owner_id`.
    - Throw an `AppError(403, 'Only project owners or admins can approve or archive programs.')` if the user is not authorized.
  </action>
  <acceptance_criteria>
    - `grep -q "403" apps/api/src/domains/projects/projects.service.ts` exits 0.
    - `grep -q "Only project owners or admins" apps/api/src/domains/projects/projects.service.ts` exits 0.
  </acceptance_criteria>
</task>
```
