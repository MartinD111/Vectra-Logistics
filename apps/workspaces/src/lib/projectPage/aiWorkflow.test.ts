import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPageWorkflowRequest,
  localPageWorkflowSchema,
  parsePageWorkflowReply,
  runPageWorkflow,
  type PageActivity,
} from './aiWorkflow';
import { applyPagePatch, parsePageProposal, type PageAiDocument, type PagePatchOperation } from './aiPatch';
import type { PageConfig } from './blocks';

const basePage = (): PageConfig => ({
  version: 1,
  blocks: [
    { id: 'intro', kind: 'heading', span: 'full', text: 'Operations', level: 1 },
    { id: 'secret-widget', kind: 'mini-program', span: 'full', programId: 'LIVE_PROG_ID', apiKey: 'SECRET_API_KEY' } as unknown as PageConfig['blocks'][number],
    { id: 'crm-1', kind: 'crm-clients', span: 'half', hiddenMeta: 'SECRET_CRM_EXTENSION' } as unknown as PageConfig['blocks'][number],
  ],
});

const baseDoc = (overrides: Partial<PageAiDocument> = {}): PageAiDocument => ({
  config: basePage(),
  projectId: 'proj-1',
  pageId: 'page-1',
  title: 'Ops Dashboard',
  ...overrides,
});

const replyJson = (operations: unknown[], reply = 'Done.', limitations: string[] = []) =>
  JSON.stringify({ version: 1, reply, limitations, operations });

test('localPageWorkflowSchema allows zero operations for clarifying and unsupported replies', () => {
  assert.equal(localPageWorkflowSchema.properties.operations.minItems, 0);
  assert.equal(localPageWorkflowSchema.properties.operations.maxItems, 30);
  assert.deepEqual(localPageWorkflowSchema.required, ['version', 'reply', 'limitations', 'operations']);
});

test('buildPageWorkflowRequest projects 0-based indices, hides secrets/opaque widgets, and includes unapplied previousProposal', () => {
  const doc = baseDoc();
  const prev: PagePatchOperation[] = [
    { op: 'insert', index: 1, block: { id: 'note-1', kind: 'callout', span: 'full', text: 'Draft note' } },
  ];
  const req = buildPageWorkflowRequest({
    document: doc,
    task: 'change',
    selectedId: null,
    messages: [
      { role: 'user', text: 'Add a note below the heading' },
      { role: 'assistant', text: 'Added a draft note proposal.' },
      { role: 'user', text: 'Translate it to Slovenian' },
    ],
    previousProposal: prev,
  });

  assert.equal(req.json, true);
  assert.equal(req.maxTokens, 4096);
  assert.equal(req.localJsonSchema, localPageWorkflowSchema);
  assert.ok(!req.prompt.includes('SECRET_API_KEY'));
  assert.ok(!req.prompt.includes('LIVE_PROG_ID'));
  assert.ok(!req.prompt.includes('SECRET_CRM_EXTENSION'));

  const payload = JSON.parse(req.prompt);
  assert.equal(payload.context.blocks[0].index, 0);
  assert.deepEqual(payload.context.blocks[1], { index: 1, id: 'secret-widget', kind: 'mini-program', editable: false });
  assert.deepEqual(payload.context.blocks[2], { index: 2, id: 'crm-1', kind: 'crm-clients', span: 'half' });
  assert.equal(payload.previousProposal.status, 'unapplied');
  assert.deepEqual(payload.previousProposal.operations, prev);
});

test('parsePageWorkflowReply strips markdown fences while keeping parsePageProposal strict', () => {
  const fenced = '```json\n' + replyJson([{ op: 'remove', targetId: 'intro' }], 'Odstranim naslov.') + '\n```';
  const parsed = parsePageWorkflowReply(fenced);
  assert.equal(parsed.reply, 'Odstranim naslov.');
  assert.equal(parsed.operations.length, 1);

  const plainFenced = '```\n' + replyJson([], 'Povej več.', []) + '\n```';
  assert.equal(parsePageWorkflowReply(plainFenced).operations.length, 0);

  // parsePageProposal must stay strict and reject markdown fences.
  assert.throws(() => parsePageProposal('```json\n{"version":1,"operations":[]}\n```'));
});

test('parsePageWorkflowReply rejects prototype keys, bad envelopes, oversized replies, and invalid operations', () => {
  const badInputs = [
    'not json',
    JSON.stringify({ version: 2, reply: 'hi', limitations: [], operations: [] }),
    JSON.stringify({ version: 1, reply: '   ', limitations: [], operations: [] }),
    JSON.stringify({ version: 1, reply: 'hi', limitations: [''], operations: [] }),
    JSON.stringify({ version: 1, reply: 'hi', limitations: [], operations: [], extra: true }),
    '{"version":1,"reply":"hi","limitations":[],"operations":[{"op":"update","targetId":"intro","changes":{"__proto__":{}}}]}',
    replyJson([{ op: 'insert', index: 0, block: { id: 'x', kind: 'embed', span: 'full', url: 'https://example.com' } }]),
    ' '.repeat(64_001),
  ];
  for (const raw of badInputs) {
    assert.throws(() => parsePageWorkflowReply(raw));
  }
});

test('runPageWorkflow returns operations: null for vague or unsupported requests without touching draft', async () => {
  const doc = baseDoc();
  const snapshot = JSON.stringify(doc.config);
  const activities: PageActivity[] = [];
  const result = await runPageWorkflow({
    document: doc,
    task: 'change',
    selectedId: null,
    messages: [{ role: 'user', text: 'Send an email to all clients automatically' }],
    signal: new AbortController().signal,
    onActivity: a => activities.push(a),
    complete: async () => ({
      text: replyJson([], 'Sending emails is not supported here.', ['Automatic email sending is unavailable.']),
    }),
  });

  assert.equal(result.operations, null);
  assert.equal(result.reply, 'Sending emails is not supported here.');
  assert.deepEqual(result.limitations, ['Automatic email sending is unavailable.']);
  assert.deepEqual(activities, ['understand', 'draft', 'validate', 'review']);
  assert.equal(JSON.stringify(doc.config), snapshot);
});

test('runPageWorkflow validates refined follow-ups against current document.config, not previousProposal', async () => {
  const doc = baseDoc();
  const previousProposal: PagePatchOperation[] = [
    { op: 'insert', index: 1, block: { id: 'temp-callout', kind: 'callout', span: 'full', text: 'Old' } },
  ];
  const calls: string[] = [];
  const result = await runPageWorkflow({
    document: doc,
    task: 'change',
    selectedId: null,
    messages: [
      { role: 'user', text: 'Add a callout' },
      { role: 'user', text: 'Change that callout to Slovenian' },
    ],
    previousProposal,
    signal: new AbortController().signal,
    complete: async req => {
      calls.push(req.prompt);
      if (calls.length === 1) {
        // Invalid delta targeting unapplied temp-callout which is not in document.config.
        return { text: replyJson([{ op: 'update', targetId: 'temp-callout', changes: { text: 'Novo' } }], 'Updated.') };
      }
      // Valid full replacement against document.config.
      return { text: replyJson([{ op: 'insert', index: 1, block: { id: 'temp-callout', kind: 'callout', span: 'full', text: 'Novo' } }], 'Posodobljeno.') };
    },
  });

  assert.equal(calls.length, 2);
  assert.match(calls[1], /Target does not exist/);
  assert.equal(result.operations?.length, 1);
  assert.equal(result.operations?.[0].op, 'insert');
});

test('runPageWorkflow retries when a follow-up copies previousProposal unchanged and pinpoints duplicate IDs on repair', async () => {
  const doc = baseDoc();
  const previousProposal: PagePatchOperation[] = [
    { op: 'insert', index: 1, block: { id: 'note-1', kind: 'callout', span: 'full', text: 'Original' } },
  ];
  const prompts: string[] = [];
  const refined = await runPageWorkflow({
    document: doc,
    task: 'change',
    selectedId: null,
    messages: [
      { role: 'user', text: 'Add a note' },
      { role: 'user', text: 'Change note to Updated' },
    ],
    previousProposal,
    signal: new AbortController().signal,
    complete: async req => {
      prompts.push(req.prompt);
      if (prompts.length === 1) {
        return { text: replyJson(previousProposal, 'Same.') };
      }
      return { text: replyJson([{ op: 'insert', index: 1, block: { id: 'note-1', kind: 'callout', span: 'full', text: 'Updated' } }], 'Updated.') };
    },
  });
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /"latestRequest":"Change note to Updated"/);
  assert.match(prompts[1], /Refined proposal did not change/);
  const firstRefined = refined.operations?.[0];
  assert.equal(firstRefined?.op, 'insert');
  if (firstRefined?.op === 'insert') assert.equal(firstRefined.block.text, 'Updated');

  const dupPrompts: string[] = [];
  const deduped = await runPageWorkflow({
    document: { ...doc, config: { version: 1, blocks: [] } },
    task: 'create',
    selectedId: null,
    messages: [{ role: 'user', text: 'Add two notes' }],
    signal: new AbortController().signal,
    complete: async req => {
      dupPrompts.push(req.prompt);
      if (dupPrompts.length === 1) {
        return {
          text: replyJson([
            { op: 'insert', index: 0, block: { id: 'dup', kind: 'callout', span: 'full', text: 'One' } },
            { op: 'insert', index: 1, block: { id: 'dup', kind: 'callout', span: 'full', text: 'Two' } },
          ]),
        };
      }
      return {
        text: replyJson([
          { op: 'insert', index: 0, block: { id: 'dup', kind: 'callout', span: 'full', text: 'One' } },
          { op: 'insert', index: 1, block: { id: 'dup-2', kind: 'callout', span: 'full', text: 'Two' } },
        ]),
      };
    },
  });
  assert.equal(dupPrompts.length, 2);
  assert.match(JSON.parse(dupPrompts[1]).instruction, /operation #2 reused duplicate block\.id="dup"/);
  assert.equal(deduped.operations?.length, 2);
});

test('runPageWorkflow performs bounded 1-retry auto-repair on invalid JSON, bad index, missing span, and duplicate ID', async () => {
  const invalidCases = [
    { name: 'invalid JSON', raw: '{broken', expectErr: /JSON object/ },
    { name: 'bad index', raw: replyJson([{ op: 'move', targetId: 'intro', index: 99 }]), expectErr: /outside this page/ },
    { name: 'missing span', raw: replyJson([{ op: 'insert', index: 0, block: { id: 'h2', kind: 'heading', level: 2, text: 'Sub' } }]), expectErr: /span/ },
    { name: 'duplicate ID', raw: replyJson([{ op: 'insert', index: 0, block: { id: 'intro', kind: 'divider', span: 'full' } }]), expectErr: /duplicate block ID/ },
  ];

  for (const tc of invalidCases) {
    const activities: PageActivity[] = [];
    const prompts: string[] = [];
    const result = await runPageWorkflow({
      document: baseDoc(),
      task: 'change',
      selectedId: null,
      messages: [{ role: 'user', text: 'Add a section' }],
      signal: new AbortController().signal,
      onActivity: a => activities.push(a),
      complete: async req => {
        prompts.push(req.prompt);
        if (prompts.length === 1) return { text: tc.raw };
        return { text: replyJson([{ op: 'insert', index: 0, block: { id: 'fixed-h2', kind: 'heading', span: 'full', level: 2, text: 'Fixed' } }], 'Fixed.') };
      },
    });
    assert.equal(prompts.length, 2, `${tc.name}: expected exactly 1 retry`);
    assert.match(prompts[1], tc.expectErr, `${tc.name}: retry must include validation error`);
    assert.deepEqual(activities, ['understand', 'draft', 'validate', 'repair', 'validate', 'review']);
    assert.equal(result.operations?.length, 1);
  }

  // Exhausted 2nd attempt throws a clear error without retrying a 3rd time.
  let attempts = 0;
  await assert.rejects(
    () => runPageWorkflow({
      document: baseDoc(),
      task: 'change',
      selectedId: null,
      messages: [{ role: 'user', text: 'Add a divider' }],
      signal: new AbortController().signal,
      complete: async () => { attempts++; return { text: 'not-json' }; },
    }),
    /after retrying.*Your draft is unchanged/,
  );
  assert.equal(attempts, 2);
});

test('runPageWorkflow does NOT retry on AbortError, TimeoutError, or network failure', async () => {
  const failures = [
    Object.assign(new Error('Aborted'), { name: 'AbortError' }),
    Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
    new Error('Failed to fetch'),
  ];
  for (const err of failures) {
    let calls = 0;
    const activities: PageActivity[] = [];
    await assert.rejects(
      () => runPageWorkflow({
        document: baseDoc(),
        task: 'change',
        selectedId: null,
        messages: [{ role: 'user', text: 'Add a note' }],
        signal: new AbortController().signal,
        onActivity: a => activities.push(a),
        complete: async () => { calls++; throw err; },
      }),
      e => e === err,
    );
    assert.equal(calls, 1);
    assert.ok(!activities.includes('repair'));
  }

  // Pre-aborted signal never calls complete.
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(
    () => runPageWorkflow({
      document: baseDoc(),
      task: 'change',
      selectedId: null,
      messages: [{ role: 'user', text: 'Hello' }],
      signal: controller.signal,
      complete: async () => { called = true; return { text: replyJson([]) }; },
    }),
    { name: 'AbortError' },
  );
  assert.equal(called, false);
});

test('runPageWorkflow enforces selected-block scoping and slash insertionIndex without mutating PageConfig', async () => {
  const doc = baseDoc();
  const original = JSON.stringify(doc.config);

  // Selected-block scope rejects insert ops and triggers repair -> succeeds with update.
  let calls = 0;
  const selectedResult = await runPageWorkflow({
    document: doc,
    task: 'selected',
    selectedId: 'intro',
    messages: [{ role: 'user', text: 'Make heading shorter' }],
    signal: new AbortController().signal,
    complete: async () => {
      calls++;
      if (calls === 1) {
        return { text: replyJson([{ op: 'insert', index: 0, block: { id: 'extra', kind: 'divider', span: 'full' } }]) };
      }
      return { text: replyJson([{ op: 'update', targetId: 'intro', changes: { text: 'Ops' } }], 'Shortened.') };
    },
  });
  assert.equal(calls, 2);
  assert.equal(selectedResult.operations?.[0].op, 'update');

  // Slash insertionIndex rejects wrong index and repairs to exact insertionIndex.
  const slashDoc = baseDoc({ insertionIndex: 1 });
  let slashCalls = 0;
  const slashResult = await runPageWorkflow({
    document: slashDoc,
    task: 'create',
    selectedId: null,
    messages: [{ role: 'user', text: 'Insert a CRM client list here' }],
    signal: new AbortController().signal,
    complete: async () => {
      slashCalls++;
      if (slashCalls === 1) {
        return { text: replyJson([{ op: 'insert', index: 0, block: { id: 'crm-new', kind: 'crm-clients', span: 'half', title: 'Clients' } }]) };
      }
      return { text: replyJson([{ op: 'insert', index: 1, block: { id: 'crm-new', kind: 'crm-clients', span: 'half', title: 'Clients' } }], 'Added CRM block.') };
    },
  });
  assert.equal(slashCalls, 2);
  assert.equal(slashResult.operations?.length, 1);

  // Applying crm-clients update preserves opaque extension fields on existing crm-1.
  const updated = applyPagePatch(doc.config, [{ op: 'update', targetId: 'crm-1', changes: { title: 'Stranke' } }]);
  assert.equal((updated.blocks[2] as unknown as { hiddenMeta: string }).hiddenMeta, 'SECRET_CRM_EXTENSION');
  assert.equal(JSON.stringify(doc.config), original);
});
