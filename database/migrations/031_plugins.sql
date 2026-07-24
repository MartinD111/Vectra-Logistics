-- Migration: Backend Plugin Registry & Install. Apply after 030. Idempotent.
--
-- Establishes the schema every later Phase 37 plan builds on: immutable
-- `plugin_versions` (keyed publisher_company_id/plugin_id/version, with
-- NULL-owner rows meaning builtin/platform-owned) and per-tenant
-- `plugin_installs` (one active install per plugin per tenant — pinned, no
-- silent auto-update). Extends `installed_action_grants` (030_actions.sql)
-- with an install-scoping column so a grant can be scoped to a specific
-- plugin install instead of only company-wide. Seeds the 4 existing
-- EXAMPLE_PLUGINS as immutable builtin version rows and backfills every
-- existing company with an auto-install + auto-confirmed grant for each,
-- so builtins keep working with zero user action (D-05).

-- plugin_versions rows are never UPDATEd after insert — the only write path
-- is INSERT ... ON CONFLICT DO NOTHING, structurally enforcing PLG-02
-- immutability. UNIQUE NULLS NOT DISTINCT (not a plain UNIQUE) is required
-- so that NULL-owner (builtin) rows still dedupe correctly on re-seed.
CREATE TABLE IF NOT EXISTS plugin_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  plugin_id TEXT NOT NULL,
  version TEXT NOT NULL,
  version_major INTEGER NOT NULL,
  version_minor INTEGER NOT NULL,
  version_patch INTEGER NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('builtin', 'company', 'ai', 'marketplace')),
  title TEXT NOT NULL,
  manifest JSONB NOT NULL,
  declared_action_kinds TEXT[] NOT NULL DEFAULT '{}',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT plugin_versions_publisher_id_version_uniq
    UNIQUE NULLS NOT DISTINCT (publisher_company_id, plugin_id, version)
);

CREATE INDEX IF NOT EXISTS plugin_versions_plugin_latest_idx
  ON plugin_versions (publisher_company_id, plugin_id, version_major DESC, version_minor DESC, version_patch DESC);

-- One active install per plugin per tenant (plugin_installs_tenant_plugin_uniq)
-- is what "pinned, no silent auto-update" means structurally: upgrading
-- UPDATEs this one row's pinned_version, never inserts a second.
CREATE TABLE IF NOT EXISTS plugin_installs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  plugin_id TEXT NOT NULL,
  pinned_version TEXT NOT NULL,
  pinned_version_id UUID NOT NULL REFERENCES plugin_versions(id) ON DELETE RESTRICT,
  origin_at_install TEXT NOT NULL CHECK (origin_at_install IN ('builtin', 'company', 'ai', 'marketplace')),
  confirmed_action_kinds TEXT[] NOT NULL DEFAULT '{}',
  installed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT plugin_installs_tenant_plugin_uniq UNIQUE (tenant_id, plugin_id)
);

CREATE INDEX IF NOT EXISTS plugin_installs_tenant_idx ON plugin_installs (tenant_id);

-- Extend installed_action_grants (030_actions.sql) with an install-scoping
-- column. A grant row with plugin_install_id IS NULL keeps the pre-existing
-- Phase 35 company-wide shape (still used by the workspace.admin-gated
-- createGrant/listGrants endpoints, unchanged). A grant row with
-- plugin_install_id set means an install-scoped grant (this phase's new
-- model). Plan 37-03 updates actions.repository.ts::createGrant's
-- ON CONFLICT target from (tenant_id, action_kind) to
-- (tenant_id, plugin_install_id, action_kind) to match this renamed
-- constraint — that repository change is NOT part of this migration.
ALTER TABLE installed_action_grants
  ADD COLUMN IF NOT EXISTS plugin_install_id UUID REFERENCES plugin_installs(id) ON DELETE CASCADE;

ALTER TABLE installed_action_grants
  DROP CONSTRAINT IF EXISTS installed_action_grants_tenant_kind_uniq;

ALTER TABLE installed_action_grants
  ADD CONSTRAINT installed_action_grants_tenant_install_kind_uniq
    UNIQUE NULLS NOT DISTINCT (tenant_id, plugin_install_id, action_kind);

-- Seed the 4 existing EXAMPLE_PLUGINS (apps/workspaces/src/lib/miniProgram/plugins/examples.ts)
-- as immutable builtin plugin_versions rows (D-01/D-02). Dollar-quoted
-- string literals avoid manually escaping the single quotes inside each
-- manifest's logic.source JS string. ON CONFLICT DO NOTHING makes re-running
-- this migration file a true no-op.
INSERT INTO plugin_versions
  (publisher_company_id, plugin_id, version, version_major, version_minor, version_patch, origin, title, manifest, declared_action_kinds, created_by)
VALUES
  (
    NULL, 'vectra.dedupe', '1.0.0', 1, 0, 0, 'builtin', 'Deduplicate rows',
    $dedupe$
    {
      "id": "vectra.dedupe",
      "version": "1.0.0",
      "title": "Deduplicate rows",
      "description": "Remove duplicate rows, keeping the first occurrence of each value in a chosen column.",
      "icon": "CopyMinus",
      "group": "process",
      "origin": "builtin",
      "settingsSchema": [
        {"key": "column", "label": "Unique by column", "type": "column"}
      ],
      "uiSchema": [
        {"node": "text", "text": "Keeps the first row for each distinct value of \"{{config.column}}\".", "variant": "muted"},
        {"node": "badge", "text": "{{vars.__dedupe_kept}} kept", "tone": "success"}
      ],
      "logic": {
        "kind": "transform",
        "source": "\n      var col = config.column;\n      if (!col) return { rows: rows };\n      var seen = {};\n      var out = [];\n      for (var i = 0; i < rows.length; i++) {\n        var key = String(rows[i][col]);\n        if (!seen[key]) { seen[key] = true; out.push(rows[i]); }\n      }\n      return { rows: out, vars: { __dedupe_kept: out.length } };\n    "
      }
    }
    $dedupe$::jsonb,
    '{}', NULL
  ),
  (
    NULL, 'vectra.wordcount', '1.0.0', 1, 0, 0, 'builtin', 'Word count column',
    $wordcount$
    {
      "id": "vectra.wordcount",
      "version": "1.0.0",
      "title": "Word count column",
      "description": "Add a column with the number of words in a chosen text column.",
      "icon": "Hash",
      "group": "process",
      "origin": "builtin",
      "settingsSchema": [
        {"key": "column", "label": "Text column", "type": "column"},
        {"key": "into", "label": "New column name", "type": "text", "default": "word_count"}
      ],
      "uiSchema": [
        {"node": "text", "text": "Counts words in \"{{config.column}}\" → \"{{config.into}}\".", "variant": "muted"}
      ],
      "logic": {
        "kind": "transform",
        "source": "\n      var col = config.column;\n      var into = config.into || 'word_count';\n      if (!col) return { rows: rows };\n      return rows.map(function (r) {\n        var copy = {};\n        for (var k in r) copy[k] = r[k];\n        var text = r[col] == null ? '' : String(r[col]).trim();\n        copy[into] = text ? text.split(/\\s+/).length : 0;\n        return copy;\n      });\n    "
      }
    }
    $wordcount$::jsonb,
    '{}', NULL
  ),
  (
    NULL, 'vectra.rowcountcallout', '1.0.0', 1, 0, 0, 'builtin', 'Row count callout',
    $rowcountcallout$
    {
      "id": "vectra.rowcountcallout",
      "version": "1.0.0",
      "title": "Row count callout",
      "description": "Shows a highlighted badge with the current row count of the incoming dataset.",
      "icon": "MessagesSquare",
      "group": "output",
      "origin": "builtin",
      "settingsSchema": [],
      "uiSchema": [
        {"node": "text", "text": "Current dataset:", "variant": "muted"},
        {"node": "badge", "text": "{{count}} rows", "tone": "neutral"}
      ],
      "logic": {"kind": "transform", "source": "return { rows: rows };"}
    }
    $rowcountcallout$::jsonb,
    '{}', NULL
  ),
  (
    NULL, 'vectra.runworkflow', '1.0.0', 1, 0, 0, 'builtin', 'Run Workflow',
    $runworkflow$
    {
      "id": "vectra.runworkflow",
      "version": "1.0.0",
      "title": "Run Workflow",
      "description": "Triggers a real saved automation via the actions domain and reports the resulting run.",
      "icon": "Zap",
      "group": "output",
      "origin": "builtin",
      "settingsSchema": [
        {"key": "workflowId", "label": "Workflow ID", "type": "text", "placeholder": "Paste a saved, active workflow ID"}
      ],
      "uiSchema": [
        {"node": "text", "text": "Runs the configured workflow when clicked.", "variant": "muted"},
        {"node": "button", "label": "Run Workflow", "action": "run"}
      ],
      "logic": {"kind": "action", "source": "return { vars: { __triggered: true } };"},
      "durableAction": {"kind": "action.workflow.run", "configFrom": {"workflow_id": "config.workflowId"}}
    }
    $runworkflow$::jsonb,
    ARRAY['action.workflow.run'], NULL
  )
ON CONFLICT ON CONSTRAINT plugin_versions_publisher_id_version_uniq DO NOTHING;

-- Backfill every existing company with an auto-install row per builtin (D-05).
INSERT INTO plugin_installs (tenant_id, plugin_id, pinned_version, pinned_version_id, origin_at_install, confirmed_action_kinds)
SELECT c.id, pv.plugin_id, pv.version, pv.id, 'builtin', pv.declared_action_kinds
FROM companies c
CROSS JOIN plugin_versions pv
WHERE pv.origin = 'builtin' AND pv.publisher_company_id IS NULL
ON CONFLICT (tenant_id, plugin_id) DO NOTHING;

-- Backfill an auto-confirmed grant row per install per declared action kind
-- (D-05). A company with zero companies rows, or the 3 non-runworkflow
-- builtins with empty declared_action_kinds, simply contribute zero grant
-- rows via unnest('{}') — this is correct, not a bug.
INSERT INTO installed_action_grants (tenant_id, action_kind, plugin_install_id, granted_by)
SELECT pi.tenant_id, unnest(pi.confirmed_action_kinds), pi.id, NULL
FROM plugin_installs pi
WHERE pi.origin_at_install = 'builtin'
ON CONFLICT ON CONSTRAINT installed_action_grants_tenant_install_kind_uniq DO NOTHING;
