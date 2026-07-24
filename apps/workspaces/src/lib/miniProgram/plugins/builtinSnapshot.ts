import type { PluginBlockManifest } from './manifest';

// Bundled builtin plugin snapshot — this is the D-02 offline-fallback copy,
// not the canonical/authoritative source. The authoritative source is the
// seeded `plugin_versions` DB rows (NULL-owner, origin='builtin') created by
// database/migrations/031_plugins.sql. This bundled copy exists purely so
// the plugin registry can render immediately/offline, before
// hydrateInstalledPlugins()'s network round-trip resolves (or if it never
// does — D-06, palette never fully empty). It must never silently diverge
// from the DB rows; builtinSnapshot.drift.test.ts enforces that structurally.

const dedupe: PluginBlockManifest = {
  id: 'vectra.dedupe',
  version: '1.0.0',
  title: 'Deduplicate rows',
  description: 'Remove duplicate rows, keeping the first occurrence of each value in a chosen column.',
  icon: 'CopyMinus',
  group: 'process',
  origin: 'builtin',
  settingsSchema: [
    { key: 'column', label: 'Unique by column', type: 'column' },
  ],
  uiSchema: [
    { node: 'text', text: 'Keeps the first row for each distinct value of "{{config.column}}".', variant: 'muted' },
    { node: 'badge', text: '{{vars.__dedupe_kept}} kept', tone: 'success' },
  ],
  logic: {
    kind: 'transform',
    source: `
      var col = config.column;
      if (!col) return { rows: rows };
      var seen = {};
      var out = [];
      for (var i = 0; i < rows.length; i++) {
        var key = String(rows[i][col]);
        if (!seen[key]) { seen[key] = true; out.push(rows[i]); }
      }
      return { rows: out, vars: { __dedupe_kept: out.length } };
    `,
  },
};

const wordCount: PluginBlockManifest = {
  id: 'vectra.wordcount',
  version: '1.0.0',
  title: 'Word count column',
  description: 'Add a column with the number of words in a chosen text column.',
  icon: 'Hash',
  group: 'process',
  origin: 'builtin',
  settingsSchema: [
    { key: 'column', label: 'Text column', type: 'column' },
    { key: 'into', label: 'New column name', type: 'text', default: 'word_count' },
  ],
  uiSchema: [
    { node: 'text', text: 'Counts words in "{{config.column}}" → "{{config.into}}".', variant: 'muted' },
  ],
  logic: {
    kind: 'transform',
    source: `
      var col = config.column;
      var into = config.into || 'word_count';
      if (!col) return { rows: rows };
      return rows.map(function (r) {
        var copy = {};
        for (var k in r) copy[k] = r[k];
        var text = r[col] == null ? '' : String(r[col]).trim();
        copy[into] = text ? text.split(/\\s+/).length : 0;
        return copy;
      });
    `,
  },
};

const rowCountCallout: PluginBlockManifest = {
  id: 'vectra.rowcountcallout',
  version: '1.0.0',
  title: 'Row count callout',
  description: 'Shows a highlighted badge with the current row count of the incoming dataset.',
  icon: 'MessagesSquare',
  group: 'output',
  origin: 'builtin',
  settingsSchema: [],
  uiSchema: [
    { node: 'text', text: 'Current dataset:', variant: 'muted' },
    { node: 'badge', text: '{{count}} rows', tone: 'neutral' },
  ],
  logic: { kind: 'transform', source: 'return { rows: rows };' },
};

const runWorkflow: PluginBlockManifest = {
  id: 'vectra.runworkflow',
  version: '1.0.0',
  title: 'Run Workflow',
  description: 'Triggers a real saved automation via the actions domain and reports the resulting run.',
  icon: 'Zap',
  group: 'output',
  origin: 'builtin',
  settingsSchema: [
    { key: 'workflowId', label: 'Workflow ID', type: 'text', placeholder: 'Paste a saved, active workflow ID' },
  ],
  uiSchema: [
    { node: 'text', text: 'Runs the configured workflow when clicked.', variant: 'muted' },
    { node: 'button', label: 'Run Workflow', action: 'run' },
  ],
  logic: { kind: 'action', source: 'return { vars: { __triggered: true } };' },
  durableAction: { kind: 'action.workflow.run', configFrom: { workflow_id: 'config.workflowId' } },
};

export const BUILTIN_PLUGIN_SNAPSHOT: PluginBlockManifest[] = [dedupe, wordCount, rowCountCallout, runWorkflow];
