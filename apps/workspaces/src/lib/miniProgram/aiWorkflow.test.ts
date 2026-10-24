import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgramWorkflow, programContext, workflowDecisionPrompt, parseWorkflowReply, type ProgramActivity, type ProgramPlan } from './aiWorkflow';
import { emptyMiniProgram } from './blocks';
import { applyPatch, buildPatchRequest, parseProposal } from './aiPatch';
import type { AiCompleteRequest } from '../api/ai.api';
import { evaluateAsync, emptyRuntimeState } from './evaluate';

const plan: ProgramPlan = { summary: 'Clean VINs', steps: ['Import CSV', 'Trim VIN', 'Show results'], limitations: [] };
const decision = (action = 'build') => JSON.stringify({ reply: 'Pripravim program.', action, plan });
const valid = JSON.stringify({ version: 1, operations: [
  { op: 'insert', index: 0, block: { id: 'input', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true } },
  { op: 'insert', index: 1, block: { id: 'clean', kind: 'transform', steps: [{ id: 'trim-vin', op: 'trim', column: 'VIN' }] } },
  { op: 'insert', index: 2, block: { id: 'results', kind: 'table', columns: [], emptyText: 'Paste data above' } },
] });
const invalid = JSON.stringify({ version: 1, operations: [{ op: 'insert', index: 0, block: { id: 'invalid', kind: 'transform', steps: [{ id: 'lookup', op: 'lookup', column: 'VIN' }] } }] });
function fixture(replies: (string | Error)[]) {
  const abort = new AbortController();
  const calls: AiCompleteRequest[] = [];
  const activities: ProgramActivity[] = [];
  const config = emptyMiniProgram('Original');
  const input = {
    action: 'chat' as const, messages: [{ role: 'user' as const, text: 'V redu, sestavi ga po dogovoru.' }],
    files: '', plan: null, config, task: 'create' as const, target: null, signal: abort.signal,
    adapter: { buildRequest: buildPatchRequest, parse: parseProposal, apply: applyPatch },
    complete: async (req: AiCompleteRequest, options: { signal: AbortSignal }) => {
      calls.push(req); assert.equal(options.signal, abort.signal);
      const reply = replies.shift(); if (reply instanceof Error) throw reply;
      assert.equal(typeof reply, 'string'); return { text: reply! };
    },
    onActivity: (value: ProgramActivity) => { activities.push(value); }, onPlan: () => {},
  };
  return { input, calls, activities, config, abort };
}

test('semantic user approval moves through plan, build and validation into inert review', async () => {
  const s = fixture([decision(), valid]);
  const result = await runProgramWorkflow(s.input);
  assert.equal(result.operations?.length, 3);
  assert.deepEqual(s.activities, ['understand', 'plan', 'build', 'validate', 'review']);
  assert.equal(s.config.blocks.length, 0);
  assert.equal(s.calls.length, 2);
  assert.match(s.calls[0].system!, /unsupported feature/);
  assert.match(s.calls[1].system!, /op:"extract"/);
  assert.match(s.calls[1].system!, /No.*JavaScript|Never.*JavaScript/);
  const generated = applyPatch(s.config, result.operations!);
  const evaluated = await evaluateAsync(generated.blocks, { ...emptyRuntimeState(), inputs: { input: [{ VIN: '  SAMPLE_A ' }, { VIN: 'SAMPLE_B  ' }] } });
  assert.deepEqual(evaluated.final, [{ VIN: 'SAMPLE_A' }, { VIN: 'SAMPLE_B' }]);
});

test('unsupported transform is repaired once against the same contract and immutable base', async () => {
  const s = fixture([decision(), invalid, valid]);
  const result = await runProgramWorkflow(s.input);
  assert.equal(result.operations?.length, 3);
  assert.ok(s.activities.includes('repair'));
  const repair = JSON.parse(s.calls[2].prompt);
  assert.match(repair.validationError, /lookup/);
  assert.equal(s.calls[1].system, s.calls[2].system);
  assert.equal(s.config.blocks.length, 0);
});

test('repair includes late report validation context from a large multi-page proposal', async () => {
  const large = JSON.stringify({ version: 1, operations: [
    { op: 'insert', index: 0, block: { id: 'intro', kind: 'text', html: 'x'.repeat(16000) } },
    { op: 'insert', index: 1, block: { id: 'late-report-marker', kind: 'records', title: 'Invalid history', fields: [{ key: 'VIN', type: 'text' }] } },
  ] });
  const s = fixture([decision(), large, valid]);
  await runProgramWorkflow(s.input);
  const repair = JSON.parse(s.calls[2].prompt);
  assert.match(repair.rejectedExcerpt, /late-report-marker/);
  assert.match(repair.validationError, /array of column-name strings/);
  assert.ok(s.calls[2].prompt.length <= 60000);
});

test('second invalid output fails without infinite retries or applying a partial batch', async () => {
  const s = fixture([decision(), invalid, invalid]);
  await assert.rejects(runProgramWorkflow(s.input), /lookup/);
  assert.equal(s.calls.length, 3);
  assert.equal(s.activities.filter(value => value === 'repair').length, 1);
  assert.ok(!s.activities.includes('review'));
  assert.equal(s.config.blocks.length, 0);
});

test('a provider failure is not retried as a schema error', async () => {
  const s = fixture([decision(), new Error('offline')]);
  await assert.rejects(runProgramWorkflow(s.input), /offline/);
  assert.equal(s.calls.length, 2);
});

test('a truncated planning string is regenerated before building with the original brief intact', async () => {
  const truncated = '{"reply":"Pripravim DVH razdelilec","action":"build","plan":{"summary":"DVH","steps":["Preberi vrstico 151 in VIN';
  const s = fixture([truncated, decision(), valid]);
  s.input.messages[0].text = 'DVH: VIN za "151", teža pred "CB".\nATVIE ima prednost. ' + 'Podrobnosti '.repeat(400);
  const result = await runProgramWorkflow(s.input);
  assert.equal(result.operations?.length, 3);
  assert.equal(s.calls.length, 3);
  assert.equal(s.calls[0].prompt, s.calls[1].prompt);
  assert.equal(s.calls[0].json, true);
  assert.equal(s.calls[1].json, true);
  assert.ok(s.calls[1].maxTokens! > s.calls[0].maxTokens!);
  assert.match(s.calls[1].system!, /Regenerate the complete response/);
  assert.deepEqual(s.activities, ['understand', 'repair', 'plan', 'build', 'validate', 'review']);
  assert.equal(s.config.blocks.length, 0);
});

test('repeated malformed planning JSON produces a useful error without starting a build', async () => {
  for (const response of ['{"reply":"unterminated', '', '{}', decision().replace('"build"', '"unknown"')]) {
    const s = fixture([response, response]);
    await assert.rejects(runProgramWorkflow(s.input), /complete, valid plan after retrying/);
    assert.equal(s.calls.length, 2);
    assert.ok(!s.activities.includes('build'));
    assert.equal(s.config.blocks.length, 0);
  }
  assert.throws(() => parseWorkflowReply('{"reply":"unterminated'), /incomplete or invalid planning response/);
});

test('planning provider failure is not mistaken for invalid JSON', async () => {
  const s = fixture([new Error('provider unavailable')]);
  await assert.rejects(runProgramWorkflow(s.input), /provider unavailable/);
  assert.equal(s.calls.length, 1);
  const retry = fixture(['{', new Error('provider unavailable')]);
  await assert.rejects(runProgramWorkflow(retry.input), /provider unavailable/);
  assert.equal(retry.calls.length, 2);
});

test('cancelling a planning repair prevents another request or any late build', async () => {
  const s = fixture(['{', decision(), valid]);
  s.input.onActivity = activity => { s.activities.push(activity); if (activity === 'repair') s.abort.abort(); };
  await assert.rejects(runProgramWorkflow(s.input), { name: 'AbortError' });
  assert.equal(s.calls.length, 1);
  assert.ok(!s.activities.includes('build'));
});

test('planning repair requests stay bounded even for escaped long requirements', async () => {
  const s = fixture(['{', decision('discuss')]);
  s.input.messages[0].text = 'DVH ' + '\\"\n'.repeat(4_000);
  s.input.files = 'Reference '.repeat(600);
  const result = await runProgramWorkflow(s.input);
  assert.equal(result.operations, null);
  for (const req of s.calls) {
    assert.ok(req.prompt.length <= 60_000);
    assert.ok(req.system!.length <= 20_000);
    assert.ok(req.maxTokens! <= 8_192);
  }
});

test('cancel at the plan boundary prevents the generation request', async () => {
  const s = fixture([decision(), valid]);
  s.input.onPlan = () => s.abort.abort();
  await assert.rejects(runProgramWorkflow(s.input), { name: 'AbortError' });
  assert.equal(s.calls.length, 1);
  assert.equal(s.config.blocks.length, 0);
});

test('late provider replies after cancellation never become a review', async () => {
  const s = fixture([decision()]);
  let release!: (value: { text: string }) => void;
  s.input.complete = async (req, options) => {
    s.calls.push(req); assert.equal(options.signal, s.abort.signal);
    return new Promise(resolve => { release = resolve; });
  };
  const result = runProgramWorkflow(s.input);
  s.abort.abort(); release({ text: decision() });
  await assert.rejects(result, { name: 'AbortError' });
  assert.ok(!s.activities.includes('review'));
});

test('clarification stays in the conversation and malformed decisions never trigger generation', async () => {
  const s = fixture([decision('discuss')]);
  const result = await runProgramWorkflow(s.input);
  assert.equal(result.operations, null);
  assert.equal(s.calls.length, 1);
  for (const value of ['{}', '{"reply":"Ready","action":"build","plan":null}', 'not json']) assert.throws(() => parseWorkflowReply(value));
});

test('bounded context preserves the original brief and latest user requirements rather than repeated summaries', () => {
  const messages = [
    { role: 'user' as const, text: 'ORIGINAL_START ' + 'x'.repeat(11_900) + ' ORIGINAL_END' },
    { role: 'assistant' as const, text: 'REPEATED_SUMMARY '.repeat(4_000) },
    { role: 'user' as const, text: 'LATEST_REQUIREMENT' },
  ];
  const context = programContext(messages, plan, 'FILE_EXCERPT '.repeat(1_000));
  assert.ok(context.length <= 12_000);
  assert.match(context, /ORIGINAL_START/); assert.match(context, /LATEST_REQUIREMENT/);
  assert.match(context, /FILE_EXCERPT/); assert.doesNotMatch(context, /REPEATED_SUMMARY/);
  const prompt = workflowDecisionPrompt('build', [{ role: 'user', text: '\\"\n'.repeat(4_000) }], plan, 'x'.repeat(6_000));
  assert.ok(prompt.length <= 20_000);
  const confirmation = JSON.parse(workflowDecisionPrompt('chat', [
    { role: 'user', text: 'Clean my CSV' },
    { role: 'assistant', text: 'Ready to build with an Excel export. Shall I start?' },
    { role: 'user', text: 'Da, kar začni.' },
  ], null, ''));
  assert.equal(confirmation.latestMessage, 'Da, kar začni.');
  assert.ok(confirmation.recentTurns.some((turn: { role: string; text: string }) => turn.role === 'assistant' && turn.text.includes('Shall I start?')));
});

test('large existing configurations leave room for requirements and keep repair requests within the API budget', async () => {
  const s = fixture([decision(), invalid, valid]);
  s.config.meta.title = 'x'.repeat(9_000);
  s.input.messages[0].text = 'Brief start ' + '\\"\n'.repeat(3_000) + ' Latest requirement';
  s.input.files = 'REFERENCE_DATA '.repeat(400);
  const result = await runProgramWorkflow(s.input);
  assert.equal(result.operations?.length, 3);
  for (const req of s.calls) assert.ok(req.prompt.length <= 60_000);
  assert.ok(JSON.parse(s.calls[1].prompt).request.includes('Latest requirement'));
});
