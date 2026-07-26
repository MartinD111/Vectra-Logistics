// AI plugin-manifest generator: turn a natural-language description into a
// draft PluginBlockManifest. Follows the same "extract pure functions ahead
// of component wiring" pattern as ../generator.ts (whole-program generation)
// and ./durableAction.ts (Phase 36) — this plan only produces the prompt
// builder + tolerant JSON parser; Plan 38-05 wires them into the authoring UI
// alongside useAiComplete() and the ALREADY-EXISTING validateManifest(), the
// real (and only) structural enforcement path (D-05/AIP-01).
//
// The model's output is never trusted directly: parseGeneratedManifest() only
// proves the response is syntactically-parseable JSON. It deliberately does
// NOT rebuild or structurally validate the manifest — that stays the caller's
// job via validateManifest(), so an AI-authored manifest goes through the
// exact same enforcement a human-authored one does, never a second, looser
// implementation.

import { IMPLEMENTED_DURABLE_ACTION_KINDS } from './manifest';

// ── Prompt construction ─────────────────────────────────────────────────────

/** Pull the first balanced JSON object out of a model response (handles stray prose / code fences). */
function extractJsonObject(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < candidate.length; i++) {
    const c = candidate[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return candidate.slice(start, i + 1); }
  }
  return null;
}

/**
 * Build the system prompt for AI plugin-manifest authoring. `datasetColumns`
 * (D-03) is additive context only — when empty, the column-hint line is
 * omitted entirely rather than sent blank.
 */
export function buildAuthoringSystemPrompt(datasetColumns: string[]): string {
  const durableActionKinds = [...IMPLEMENTED_DURABLE_ACTION_KINDS].join(', ');

  const lines = [
    'You are authoring ONE plugin block manifest for this platform\'s mini-program builder.',
    'A plugin block manifest is a versioned, JSON-serializable definition of a block kind —',
    'it never ships React/HTML. It declares a settings form, a constrained UI tree, and a small',
    'sandboxed JS transform/action function.',
    '',
    'Respond with ONLY a JSON object of this exact shape (no markdown, no prose):',
    '{',
    '  "id": string,            // stable id, e.g. "com.acme.dedupe"',
    '  "version": "1.0.0",',
    '  "title": string,',
    '  "description": string,',
    '  "icon": string,          // lucide icon name',
    '  "group": "input" | "process" | "output" | "layout",',
    '  "settingsSchema": [ FieldSpec, ... ],',
    '  "uiSchema": [ UiNode, ... ],',
    '  "logic": { "kind": "transform" | "action", "source": string },',
    '  "durableAction"?: { "kind": string, "configFrom": { [key: string]: string } }',
    '}',
    '',
    'FieldSpec (settingsSchema entries) — each has "key", "label", "type", plus optional',
    '"options" (for "select"), "placeholder", "default". "type" must be one of:',
    '- "text" — single-line text input',
    '- "number" — numeric input',
    '- "boolean" — checkbox/toggle',
    '- "select" — dropdown; requires "options": string[]',
    '- "textarea" — multi-line text input',
    '- "column" — dropdown of columns in the incoming dataset',
    '- "code" — small code/text area (advisory only)',
    '',
    'UiNode (uiSchema entries) — a constrained tree of fixed rendering primitives. "node" must',
    'be one of:',
    '- "text" — { node: "text", text, variant?: "body"|"heading"|"muted" }',
    '- "badge" — { node: "badge", text, tone?: "neutral"|"success"|"warn"|"danger" }',
    '- "button" — { node: "button", label, action } (action = id passed to logic)',
    '- "input" — { node: "input", label?, bindVar, placeholder? }',
    '- "progress" — { node: "progress", bindVar } (0..100 from vars)',
    '- "table" — { node: "table", columns?, source?: "dataset" }',
    '- "list" — { node: "list", bindVar } (vars[bindVar] = string[])',
    '- "row" — { node: "row", children: UiNode[] }',
    '- "stack" — { node: "stack", children: UiNode[] }',
    '',
    'logic.kind is "transform" (pure dataset processor: (rows, config, vars) => rows) or',
    '"action" (triggered by a button UiNode; receives (rows, config, vars, actionId) and',
    'returns { rows?, vars? } to merge back). logic.source is the JS function body only.',
    '',
    `durableAction is OPTIONAL. If included, "kind" MUST be exactly one of: ${durableActionKinds}.`,
    '"configFrom" maps a backend input key to a "config.<field>" or "vars.<name>" source path.',
  ];

  if (datasetColumns.length > 0) {
    lines.push(
      '',
      `The current dataset's columns are: ${datasetColumns.join(', ')}. Prefer these exact names`,
      'for any \'column\'-type settingsSchema field\'s default or description.'
    );
  }

  return lines.join('\n');
}

// ── Response parsing (syntax only — NOT structural validation) ─────────────

export interface ParseManifestResult {
  ok: boolean;
  manifest?: unknown;
  error?: string;
}

/**
 * Tolerantly extract + parse a JSON object from a raw model response. Stops
 * at "is this syntactically valid JSON?" — the caller runs the result through
 * validateManifest() (manifest.ts) for structural/vocabulary enforcement,
 * the same path a human-authored manifest goes through (D-05/AIP-01).
 */
export function parseGeneratedManifest(raw: string): ParseManifestResult {
  const json = extractJsonObject(raw);
  if (!json) return { ok: false, error: 'No JSON object found in the response.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return { ok: false, error: `Response was not valid JSON: ${e instanceof Error ? e.message : 'parse error'}` };
  }

  return { ok: true, manifest: parsed };
}
