-- Migration: Program Templates and Project Types (Phase 56)
-- Apply after 039. Idempotent.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Add is_template to programs table
ALTER TABLE programs ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT false;

-- 2. Add type to projects table (to categorize projects)
ALTER TABLE projects ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'generic';

CREATE INDEX IF NOT EXISTS programs_is_template_idx ON programs (is_template);
CREATE INDEX IF NOT EXISTS projects_type_idx ON projects (type);
