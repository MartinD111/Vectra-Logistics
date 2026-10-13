import test from 'node:test';
import assert from 'node:assert/strict';
import { PageConfigHistory, movePageBlock, removePageBlock, slashChange, slashChangeBlocks, spanClass, pageFieldChange } from './canvasCommands';
import { emptyPageConfig, type PageConfig, type PageBlock } from './blocks';

const fixture = (): PageConfig => ({ ...emptyPageConfig(), blocks: [
  { id: 'first', kind: 'rich-text', span: 'half', html: '<p>Text <span data-mention-id="kept">mention</span></p>' },
  { id: 'second', kind: 'heading', span: 'half', text: 'Second', level: 2 },
  { id: 'nested', kind: 'toggle', span: 'third', title: 'Nested', children: [{ id: 'child', kind: 'rich-text', span: 'full', html: 'Child' }], open: true } as unknown as PageBlock,
] });
test('responsive classes adapt saved spans without inline grid rules or configuration writes', () => {
  assert.equal(spanClass('half'), 'col-span-1 md:col-span-3');
  assert.equal(spanClass('third'), 'col-span-1 md:col-span-2');
  assert.equal(spanClass('full'), 'col-span-1 md:col-span-6');
});
test('move boundaries are no-ops; structural move preserves nested data and unknown fields', () => {
  const config = { ...fixture(), future: { keep: true } };
  assert.equal(movePageBlock(config, 'first', -1), config);
  assert.equal(movePageBlock(config, 'nested', 1), config);
  const moved = movePageBlock(config, 'nested', -1);
  assert.deepEqual(moved.blocks.map(b => b.id), ['first', 'nested', 'second']);
  assert.equal(moved.blocks[1], config.blocks[2]);
  assert.deepEqual((moved as any).future, { keep: true });
});
test('remove focuses next, then previous, then empty; removing never mutates source config', () => {
  const config = fixture(), before = JSON.stringify(config);
  assert.equal(removePageBlock(config, 'first').focusId, 'second');
  assert.equal(removePageBlock(config, 'nested').focusId, 'second');
  assert.equal(removePageBlock({ ...config, blocks: [config.blocks[0]] }, 'first').focusId, null);
  assert.equal(JSON.stringify(config), before);
});
test('empty slash content conversion retains stable host identity/span; nonempty text keeps clean mention HTML', () => {
  const config = fixture(), created: PageBlock = { id: 'new', kind: 'heading', span: 'full', text: '', level: 1 };
  const converted = slashChange(config, 0, created, { isEmpty: true, cleanHtml: '' }, true);
  assert.equal(converted.focusId, 'first');
  assert.equal(converted.config.blocks[0].id, 'first');
  assert.equal(converted.config.blocks[0].span, 'half');
  const inserted = slashChange(config, 0, created, { isEmpty: false, cleanHtml: '<p data-mention-id="kept">Keep</p>' }, true);
  assert.equal((inserted.config.blocks[0] as any).html, '<p data-mention-id="kept">Keep</p>');
  assert.equal(inserted.config.blocks[1].id, 'new');
});
test('nested slash changes stay inside their sibling list and retain unrelated nested fields exactly', () => {
  const children = [
    { id: 'child-a', kind: 'rich-text', span: 'half', html: '', legacy_value: { keep: true } },
    { id: 'child-b', kind: 'heading', span: 'third', text: 'Unchanged', nested_unknown: ['keep'] },
  ] as unknown as PageBlock[];
  const created = { id: 'new-child', kind: 'heading', span: 'full', text: 'Created' } as PageBlock;
  const result = slashChangeBlocks(children, 0, created, { isEmpty: false, cleanHtml: '<p>Text</p>' }, true);
  assert.deepEqual(result.blocks, [
    { id: 'child-a', kind: 'rich-text', span: 'half', html: '<p>Text</p>', legacy_value: { keep: true } },
    created,
    children[1],
  ]);
  assert.equal(result.focusId, 'new-child');
  assert.deepEqual(children, [
    { id: 'child-a', kind: 'rich-text', span: 'half', html: '', legacy_value: { keep: true } },
    { id: 'child-b', kind: 'heading', span: 'third', text: 'Unchanged', nested_unknown: ['keep'] },
  ]);
});
test('widget slash always inserts, and top-level history exact undo preserves nested blocks', () => {
  const config = fixture(), h = new PageConfigHistory(config);
  h.apply(slashChange(config, 0, { id: 'widget', kind: 'calendar', span: 'full' }, { isEmpty: true, cleanHtml: '' }, false).config);
  assert.equal(h.current.blocks[0].id, 'first');
  assert.equal(h.current.blocks[1].id, 'widget');
  assert.equal(h.undo(), config);
  assert.equal(h.canUndo, false);
  assert.equal(h.redo().blocks[1].id, 'widget');
});
test('same-field 400ms grouping plus explicit commit and new edits after Undo clear redo', () => {
  const config = fixture(), h = new PageConfigHistory(config);
  const next = (text: string) => ({ ...h.current, blocks: h.current.blocks.map(b => b.id === 'second' ? { ...b, text } : b) as PageBlock[] });
  h.apply(next('A'), 'heading:text', 100);
  h.apply(next('AB'), 'heading:text', 200);
  assert.equal(h.undo(), config);
  h.redo(); h.commit(); const before = h.current;
  h.apply(next('ABC'), 'heading:text', 300);
  assert.equal(h.undo(), before);
  h.apply(next('New'), 'heading:text', 500);
  assert.equal(h.canRedo, false);
});
test('history bounds to 100 entries and no-op emits no extra transaction; array edits remain atomic', () => {
  const initial = fixture(), h = new PageConfigHistory(initial);
  assert.equal(h.apply({ ...initial }), initial);
  for (let i = 0; i < 105; i++) h.apply({ ...initial, future: i } as PageConfig);
  let count = 0; while (h.canUndo) { h.undo(); count++; }
  assert.equal(count, 100);
  assert.equal(pageFieldChange(initial.blocks[0], { ...initial.blocks[0], span: 'full' }), 'block:first.span');
  assert.equal(pageFieldChange(initial.blocks[2], { ...initial.blocks[2], children: [] } as unknown as PageBlock), undefined);
});
