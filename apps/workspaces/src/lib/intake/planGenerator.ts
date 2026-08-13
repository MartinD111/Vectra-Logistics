import { buildBlockCatalogue, parseGeneratedConfig } from '../miniProgram/generator';
import type { ProjectPlan, PlanPhase, PlanStep } from '../api/records.api';

export function generatePlanPrompt(contextJson: any, brief: string): string {
  const contextFormatted = typeof contextJson === 'string' ? contextJson : JSON.stringify(contextJson, null, 2);
  const blockCatalogue = buildBlockCatalogue();

  return [
    'You are an AI Project Planner and Mini-Program Architect.',
    'Based on the provided Project Context and User Brief, generate a structured Project Plan along with a Mini-Program Blueprint.',
    '',
    'Project Brief:',
    brief,
    '',
    'Project Context & Decisions:',
    contextFormatted,
    '',
    'Available Mini-Program Block Kinds for Blueprint:',
    blockCatalogue,
    '',
    'Respond with ONLY a JSON object matching this exact schema (no markdown formatting, no prose):',
    '{',
    '  "title": string,',
    '  "description": string,',
    '  "phases": [',
    '    {',
    '      "id": string,',
    '      "title": string,',
    '      "description": string,',
    '      "steps": [',
    '        {',
    '          "id": string,',
    '          "name": string,',
    '          "description": string,',
    '          "inputContract": string,',
    '          "outputContract": string,',
    '          "verificationCheckpoint": string,',
    '          "requiresHumanApproval": boolean,',
    '          "approvalReason": string',
    '        }',
    '      ]',
    '    }',
    '  ],',
    '  "blueprint": {',
    '    "meta": { "title": string, "subtitle"?: string },',
    '    "blocks": [ { "kind": string, ...fields } ]',
    '  }',
    '}',
    '',
    'Rules:',
    '- Provide clear phases and actionable steps.',
    '- Each step MUST specify "inputContract" (data structure expected), "outputContract" (data structure produced), and "verificationCheckpoint" (acceptance criteria).',
    '- Mark "requiresHumanApproval": true for any step with external side effects (e.g. sending emails, deleting data, financial transfers, external API calls) and state the "approvalReason".',
    '- The "blueprint" MUST include valid blocks from the available block catalogue above.',
  ].join('\n');
}

export function parseGeneratedPlan(rawText: string): { ok: boolean; plan?: ProjectPlan; error?: string } {
  let cleaned = rawText.trim();
  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch) {
    cleaned = fencedMatch[1].trim();
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end < 0 || end < start) {
    return { ok: false, error: 'No JSON object found in response.' };
  }

  const jsonStr = cleaned.slice(start, end + 1);
  let parsed: any;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }

  if (!parsed.title || !Array.isArray(parsed.phases)) {
    return { ok: false, error: 'Plan JSON is missing title or phases array.' };
  }

  const phases: PlanPhase[] = parsed.phases.map((p: any, idx: number) => ({
    id: p.id || `phase-${idx + 1}`,
    title: p.title || `Phase ${idx + 1}`,
    description: p.description || '',
    steps: Array.isArray(p.steps)
      ? p.steps.map((s: any, sIdx: number) => ({
          id: s.id || `step-${idx + 1}-${sIdx + 1}`,
          name: s.name || `Step ${sIdx + 1}`,
          description: s.description || '',
          inputContract: s.inputContract || 'Dataset / Input Record',
          outputContract: s.outputContract || 'Structured Record Output',
          verificationCheckpoint: s.verificationCheckpoint || 'Output contract validated',
          requiresHumanApproval: Boolean(s.requiresHumanApproval),
          approvalReason: s.approvalReason || (s.requiresHumanApproval ? 'Requires user verification' : undefined),
        }))
      : [],
  }));

  let blueprintConfig: any = null;
  if (parsed.blueprint) {
    const bpResult = parseGeneratedConfig(JSON.stringify(parsed.blueprint));
    if (bpResult.ok && bpResult.config) {
      blueprintConfig = bpResult.config;
    }
  }

  const hasHumanApproval = phases.some((ph) => ph.steps.some((st) => st.requiresHumanApproval));

  const plan: ProjectPlan = {
    projectId: parsed.projectId || '',
    title: parsed.title,
    description: parsed.description || '',
    status: 'draft',
    phases,
    blueprint: blueprintConfig || { version: 2, meta: { title: parsed.title }, blocks: [] },
    humanApprovalRequired: hasHumanApproval,
    createdAt: new Date().toISOString(),
  };

  return { ok: true, plan };
}
