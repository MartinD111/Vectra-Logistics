import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPagePatch, buildPagePatchRequest, describePageOperation, parsePageProposal, previewPagePatch, type PageAiDocument, type PagePatchOperation } from './aiPatch';
import { PageConfigHistory } from './canvasCommands';
import type { PageConfig } from './blocks';

const page = (): PageConfig => ({ version: 1, blocks: [
  { id: 'heading', kind: 'heading', span: 'full', text: 'Handover', level: 1 },
  { id: 'widget', kind: 'mini-program', span: 'full', programId: 'SECRET_PROGRAM', secret: 'SECRET_SETTINGS' } as unknown as PageConfig['blocks'][number],
] });
const doc = (): PageAiDocument => ({ config: page(), projectId: 'project-a', pageId: 'page-a', title: 'Handover page' });
const parse = (operations: unknown[]) => parsePageProposal(JSON.stringify({ version: 1, operations })).operations;

test('insert and move must explicitly name a destination; malformed batches leave the draft intact', () => {
  const config = page(), original = JSON.stringify(config);
  for (const operation of [
    { op: 'insert', block: { id: 'new-heading', kind: 'heading', span: 'full', level: 2, text: 'New' } },
    { op: 'move', targetId: 'heading' },
  ]) {
    assert.throws(() => parse([operation]), /Destination/);
    assert.throws(() => applyPagePatch(config, [operation] as PagePatchOperation[]), /Destination/);
    assert.equal(JSON.stringify(config), original);
  }
});

test('removal review describes supported content without exposing opaque stored extension fields', () => {
  const document = doc();
  Object.assign(document.config.blocks[0], { privateExtension: 'DO_NOT_SHOW_STORED_EXTENSION' });
  const description = describePageOperation(document, { op: 'remove', targetId: 'heading' });
  assert.ok(!JSON.stringify(description).includes('DO_NOT_SHOW_STORED_EXTENSION'));
  assert.match(JSON.stringify(description), /Handover/);
});

test('existing content projected as opaque cannot be selected, replaced, removed or moved by page AI', () => {
  const document = doc();
  document.config.blocks.push({ id: 'legacy', kind: 'rich-text', span: 'full', html: '<p><a href="https://example.invalid">Existing link</a></p>' });
  const context = JSON.parse(buildPagePatchRequest(document, 'change', 'Refine content', null).prompt).context;
  assert.deepEqual(context.blocks[2], { id: 'legacy', kind: 'rich-text', editable: false });
  assert.throws(() => buildPagePatchRequest(document, 'selected', 'Rewrite', 'legacy'), /supported content block/);
  for (const operation of [
    { op: 'remove', targetId: 'legacy' }, { op: 'move', targetId: 'legacy', index: 0 },
    { op: 'update', targetId: 'legacy', changes: { html: '<p>Replacement</p>' } },
  ]) {
    assert.throws(() => applyPagePatch(document.config, [operation] as PagePatchOperation[]), /outside.*scope/);
    assert.match(JSON.stringify(document.config.blocks[2]), /Existing link/);
  }
});

test('page AI acceptance is one undoable transaction; preserves opaque configuration and manual editing', () => {
  const base = page(), history = new PageConfigHistory(base);
  const ops = parse([
    { op: 'insert', index: 1, block: { id: 'tasks', kind: 'checklist', span: 'full', items: [{ id: 'task-1', text: 'Confirm handover', done: false }] } },
    { op: 'update', targetId: 'heading', changes: { text: 'Team handover' } },
  ]);
  const next = applyPagePatch(base, ops);
  assert.equal(base.blocks.length, 2);
  assert.deepEqual(next.blocks[2], base.blocks[1]);
  history.commit(); history.apply(next);
  assert.deepEqual(history.undo(), base);
  assert.deepEqual(history.redo(), next);
  history.apply(applyPagePatch(next, parse([{ op: 'update', targetId: 'tasks', changes: { items: [{ id: 'task-1', text: 'Manually edited', done: true }] } }])));
  assert.equal((history.current.blocks[1] as { items: { done: boolean }[] }).items[0].done, true);
});

test('page context projects safe fields only; selected scope omits unrelated content', () => {
  const d = doc();
  (d.config.blocks[0] as unknown as Record<string, unknown>).secret = 'SECRET_EXTENSION';
  const full = buildPagePatchRequest(d, 'change', 'Add tasks', null);
  assert.ok(!JSON.stringify(full).includes('SECRET_'));
  const context = JSON.parse(full.prompt).context;
  assert.deepEqual(context.blocks[1], { id: 'widget', kind: 'mini-program', editable: false });
  assert.equal(context.projectId, 'project-a');
  const selected = buildPagePatchRequest(d, 'selected', 'Rename', 'heading');
  assert.equal(JSON.parse(selected.prompt).context.blocks.length, 1);
  assert.ok(!selected.prompt.includes('widget'));
  assert.throws(() => buildPagePatchRequest(d, 'selected', 'Change', 'widget'), /supported/);
});

test('atomic refusal protects other blocks, IDs, metadata and unsupported effects', () => {
  const base = page(), original = JSON.stringify(base);
  const valid = { op: 'update', targetId: 'heading', changes: { text: 'Changed' } };
  for (const op of [
    { op: 'remove', targetId: 'widget' }, { op: 'move', targetId: 'widget', index: 0 },
    { op: 'update', targetId: 'heading', changes: { id: 'changed' } },
    { op: 'update', targetId: 'heading', changes: { kind: 'code' } },
    { op: 'update', targetId: 'heading', changes: { level: 0 } },
    { op: 'insert', index: 0, block: { id: 'new', kind: 'embed', span: 'full', url: 'https://example.com' } },
    { op: 'metadata', changes: { title: 'Unexpected' } },
    { op: 'execute', action: 'send-email' },
    { op: 'remove', targetId: 'missing' },
  ]) {
    assert.throws(() => applyPagePatch(base, parse([valid, op])));
    assert.equal(JSON.stringify(base), original);
  }
  assert.throws(() => applyPagePatch(base, parse([valid]), 'widget'), /captured/);
  assert.throws(() => applyPagePatch(base, parse([{ op: 'update', targetId: 'heading', changes: { text: 'Handover' } }])), /do not change/);
});

test('strict nested shapes, unsafe HTML, budgets, prototype keys and duplicate IDs are rejected', () => {
  for (const raw of ['not json', '{"version":1,"operations":[],"extra":1}', '{"version":1,"operations":[{"op":"update","targetId":"heading","changes":{"__proto__":{}}}]}', ' '.repeat(64001)]) assert.throws(() => parsePageProposal(raw));
  for (const candidate of [
    { id: 'new', kind: 'rich-text', span: 'full', html: '<img src="https://example.com">' },
    { id: 'new', kind: 'rich-text', span: 'full', html: '<p onclick="alert(1)">Bad</p>' },
    { id: 'new', kind: 'rich-text', span: 'full', html: '<a href="javascript:x">Bad</a>' },
    { id: 'new', kind: 'checklist', span: 'full', items: [{ id: 'a', text: 'x', done: false }, { id: 'a', text: 'y', done: true }] },
    { id: 'new', kind: 'table', span: 'full', rows: [['A', 'B'], ['X']] },
    { id: 'new', kind: 'heading', span: 'invalid', text: 'X', level: 2 },
    { id: 'new', kind: 'heading', text: 'Missing span', level: 2 },
  ]) assert.throws(() => parse([{ op: 'insert', index: 0, block: candidate }]));
  assert.throws(() => applyPagePatch(page(), parse([{ op: 'insert', index: 0, block: { id: 'heading', kind: 'divider', span: 'full' } }])));
  const d = doc(); d.config.blocks[0] = { id: 'big', kind: 'table', span: 'full', rows: Array.from({ length: 40 }, () => ['x'.repeat(1000)]) };
  assert.throws(() => buildPagePatchRequest(d, 'change', 'Shorten', null), /too large/);
  assert.throws(() => buildPagePatchRequest(doc(), 'change', 'x'.repeat(4001), null), /4,000/);
});

test('supported content inserts and ordering are bounded; review shows removed content', () => {
  const operations = parse([
    { op: 'insert', index: 0, block: { id: 'text', kind: 'rich-text', span: 'full', html: '<p>Hello <strong>team</strong></p>' } },
    { op: 'insert', index: 1, block: { id: 'list', kind: 'list', span: 'full', style: 'bulleted', html: '<ul><li>Plan</li></ul>' } },
    { op: 'insert', index: 2, block: { id: 'table', kind: 'table', span: 'half', rows: [['Owner', 'Task'], ['Team', 'Handover']] } },
    { op: 'move', targetId: 'heading', index: 0 },
  ]);
  const result = applyPagePatch(page(), operations);
  assert.deepEqual(result.blocks.map(b => b.id), ['heading', 'text', 'list', 'table', 'widget']);
  const removal: PagePatchOperation = { op: 'remove', targetId: 'heading' };
  assert.ok(describePageOperation(doc(), removal).changes.some(change => change.before === 'Handover' && change.after === 'Removed'));
  assert.throws(() => applyPagePatch(page(), [{ op: 'move', targetId: 'heading', index: 50 }]), /outside/);
});

test('slash scope stages exactly one filled insert at the captured position', () => {
  const d = { ...doc(), insertionIndex: 1 };
  const req = buildPagePatchRequest(d, 'create', 'Add a handover checklist here', null);
  assert.equal(JSON.parse(req.prompt).context.insertionIndex, 1);
  const insert = parse([{ op: 'insert', index: 1, block: { id: 'note', kind: 'callout', span: 'full', text: 'Filled guidance' } }]);
  assert.equal(applyPagePatch(d.config, insert, null, 1).blocks[1].id, 'note');
  assert.throws(() => applyPagePatch(d.config, [{ ...insert[0], index: 0 } as PagePatchOperation], null, 1), /captured position/);
  assert.throws(() => applyPagePatch(d.config, [...insert, ...insert], null, 1), /one block/);
  assert.throws(() => applyPagePatch(d.config, parse([{ op: 'remove', targetId: 'heading' }]), null, 1), /only insert/);
  assert.throws(() => buildPagePatchRequest(d, 'change', 'Change elsewhere', null), /scope/);
});

test('AI mini-program spaces stay unconfigured; linked programs and live board provisioning are refused', () => {
  const insert = parse([{ op: 'insert', index: 0, block: { id: 'space', kind: 'mini-program', span: 'full', programId: null } }]);
  const result = applyPagePatch(page(), insert);
  assert.equal((result.blocks[0] as { programId: string | null }).programId, null);
  assert.match(describePageOperation(doc(), insert[0]).note, /Unconfigured/);
  assert.throws(() => parse([{ op: 'insert', index: 0, block: { id: 'space', kind: 'mini-program', span: 'full', programId: 'invented-program' } }]), /unconfigured/);
  assert.throws(() => applyPagePatch(page(), [{ op: 'remove', targetId: 'widget' }]), /Linked mini programs/);
  assert.throws(() => parse([{ op: 'insert', index: 0, block: { id: 'board', kind: 'collection-view', span: 'full', collectionId: null, viewId: null } }]), /Unsupported field/);
});

test('ordered review reflects earlier moves and edits without changing the source document', () => {
  const document = doc();
  const ops = parse([
    { op: 'move', targetId: 'heading', index: 1 },
    { op: 'update', targetId: 'heading', changes: { text: 'Middle' } },
    { op: 'remove', targetId: 'heading' },
  ]);
  const preview = previewPagePatch(document, ops, null);
  assert.match(preview[1].label, /at position 2/);
  assert.equal(preview[2].changes.find(change => change.field === 'text')?.before, 'Middle');
  assert.equal(previewPagePatch(document, [ops[2]], null)[0].changes.find(change => change.field === 'text')?.before, 'Handover');
  assert.deepEqual(document, doc());
});

test('preview and apply require the same inserted target and obey the same selection scope', () => {
  const document = doc();
  const ops = parse([
    { op: 'insert', index: 0, block: { id: 'new', kind: 'heading', level: 2, span: 'full', text: 'Draft' } },
    { op: 'update', targetId: 'new', changes: { text: 'Final' } },
  ]);
  assert.deepEqual(previewPagePatch(document, ops, null)[1].changes, [{ field: 'text', before: 'Draft', after: 'Final' }]);
  assert.throws(() => previewPagePatch(document, ops.slice(1), null), /Target does not exist/);
  assert.throws(() => applyPagePatch(document.config, ops.slice(1)), /Target does not exist/);
  assert.throws(() => previewPagePatch(document, ops, 'heading'));
  assert.deepEqual(document, doc());
});

test('crm-clients supports optional title, protects extension fields, and validates title length', () => {
  const base: PageConfig = {
    version: 1,
    blocks: [
      { id: 'crm-existing', kind: 'crm-clients', span: 'half', internalConfig: 'SECRET_CRM_EXT' } as unknown as PageConfig['blocks'][number],
    ],
  };
  const d: PageAiDocument = { config: base, projectId: 'project-a', pageId: 'page-a', title: 'CRM page' };
  const req = buildPagePatchRequest(d, 'change', 'Rename CRM block', null);
  assert.ok(!req.prompt.includes('SECRET_CRM_EXT'));
  const ctx = JSON.parse(req.prompt).context;
  assert.deepEqual(ctx.blocks[0], { id: 'crm-existing', kind: 'crm-clients', span: 'half' });

  const ops = parse([
    { op: 'update', targetId: 'crm-existing', changes: { title: 'Key accounts' } },
    { op: 'insert', index: 1, block: { id: 'crm-new', kind: 'crm-clients', span: 'full' } },
  ]);
  const next = applyPagePatch(base, ops);
  assert.equal((next.blocks[0] as unknown as { internalConfig: string }).internalConfig, 'SECRET_CRM_EXT');
  assert.equal((next.blocks[0] as { title?: string }).title, 'Key accounts');
  assert.equal((next.blocks[1] as { kind: string }).kind, 'crm-clients');

  const desc = describePageOperation(d, ops[1]);
  assert.match(desc.note, /live CRM client list/);
  assert.ok(!JSON.stringify(describePageOperation(d, ops[0])).includes('SECRET_CRM_EXT'));

  assert.throws(() => parse([{ op: 'insert', index: 0, block: { id: 'bad-crm', kind: 'crm-clients', span: 'half', title: 'x'.repeat(201) } }]), /200/);
  assert.throws(() => parse([{ op: 'insert', index: 0, block: { id: 'bad-crm2', kind: 'crm-clients', span: 'half', title: 123 } }]), /text/);
  assert.throws(() => parse([{ op: 'insert', index: 0, block: { id: 'bad-crm3', kind: 'crm-clients', span: 'half', clients: [] } }]), /Unsupported field/);
});
