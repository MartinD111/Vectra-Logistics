# Phase 56: Project-Based Program Catalogue - Research

## Context & Objectives
The goal of this phase is to reorganize mini programs by project, define lifecycle statuses, and add clear template metadata (PROG-01, PROG-02, PROG-03).

## Current Codebase State
- **Tables**: `projects` and `programs` (migrations `004_projects_and_programs.sql`, `039_project_operating_model.sql`).
- **Programs Schema**: Currently contains `id`, `company_id`, `project_id`, `name`, `description`, `type`, `status`, `config`, `created_by`, `created_at`, `updated_at`.
- **Types**: `Program` interface in `projects.types.ts`.
- **DTOs**: `program.dto.ts` for creation/updates.

## Key Changes Needed (Based on 56-CONTEXT.md)
1. **Template Storage**: We need to add an `is_template` boolean to the `programs` table. We should add a new SQL migration (`040_program_templates.sql`) to `ALTER TABLE programs ADD COLUMN is_template BOOLEAN NOT NULL DEFAULT false;`.
2. **Project Types**: We need to define project types as static enums. This can be added to `projects.types.ts` as `export type ProjectType = 'logistics' | 'ltl' | 'generic';` (or similar depending on domain requirements). Also need to add `type` column to `projects` if it doesn't exist, or use `programs.type`. Wait, the context said "Pick a project type first... then see applicable programs." Projects themselves have types, or Programs have types? "Project Types are defined as Static enums/constants". Let's add `project_type` column to `projects`.
3. **Lifecycle Permissions**: Program transitions to `approved` or `archived` should check if the actor is an admin or the `owner_id` of the associated `project`. This logic goes into `projects.service.ts` or `programs.service.ts`.
4. **UI Presentation**: Drill-down UI in the frontend. We will need an API endpoint to list program templates and project types, likely in `projects.controller.ts`.
5. **Program Metadata**: Input/Output schemas. These should be stored inside the `config` JSONB column as `{ input_schema: {...}, output_schema: {...}, purpose: "..." }`.

## Validation Architecture
- Check that migration `040_program_templates.sql` is created and applies cleanly.
- Verify that `projects.types.ts` is updated with `is_template` and `ProjectType`.
- Verify `programs.service.ts` correctly restricts approval transitions.

## RESEARCH COMPLETE
