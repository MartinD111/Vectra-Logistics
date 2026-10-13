import test from 'node:test';
import assert from 'node:assert/strict';
import { ConfigHistory, moveBlock, removeBlock, changedField, applyGenerated, sameConfig } from './editorCommands';
import { emptyMiniProgram, type MiniProgramConfig } from './blocks';

const fixture = (): MiniProgramConfig => ({ ...emptyMiniProgram('Program'), blocks: [
  { id: 'input', kind: 'paste-input', label: 'Paste', delimiter: 'auto', hasHeader: true },
  { id: 'process', kind: 'transform', steps: [], dataSource: { blockId: 'input' } },
  { id: 'output', kind: 'table', columns: [], emptyText: 'Empty', dataSource: { blockId: 'process' } },
] });

test('history groups contiguous same-field edits for 400 ms, commits on blur and bounds 100 entries', () => {
  const initial = fixture(), history = new ConfigHistory(initial);
  const title = (text: string) => ({ ...history.current, meta: { ...history.current.meta, title: text } });
  history.apply(title('A'), 'meta.title', 0);
  history.apply(title('AB'), 'meta.title', 200);
  assert.equal(history.undo(), initial);
  assert.equal(history.redo().meta.title, 'AB');
  history.apply(title('ABC'), 'meta.title', 300);
  history.commit();
  history.apply(title('ABCD'), 'meta.title', 301);
  assert.equal(history.undo().meta.title, 'ABC');
  history.apply(title('NEW'), 'meta.title', 1000);
  assert.equal(history.canRedo, false);
  for (let i = 0; i < 120; i++) history.apply(title(`Edit ${i}`));
  let undos = 0;
  while (history.canUndo) { history.undo(); undos++; }
  assert.equal(undos, 100);
});

test('dependency-invalid moves are rejected; source removal is disclosed and history restores exact links', () => {
  const config = fixture();
  assert.equal(moveBlock(config, 'process', -1).config, config);
  assert.match(moveBlock(config, 'process', -1).error!, /before its data source/);
  assert.equal(moveBlock(config, 'input', 1).config, config);
  const removed = removeBlock(config, 'input');
  assert.equal(removed.repaired, 1);
  assert.equal((removed.config.blocks[0] as { dataSource?: unknown }).dataSource, undefined);
  assert.deepEqual((removed.config.blocks[1] as { dataSource?: unknown }).dataSource, { blockId: 'process' });
  const history = new ConfigHistory(config);
  history.apply(removed.config);
  assert.equal(history.undo(), config);
  assert.equal(history.redo(), removed.config);
});

test('valid structural edits, metadata and AI replacements share history without rewriting IDs or extra fields', () => {
  const config = { ...fixture(), custom: { retained: true } };
  const history = new ConfigHistory(config);
  const generated = { ...emptyMiniProgram('AI'), blocks: [{ id: 'ai', kind: 'text' as const, html: '<p>AI</p>' }] };
  history.apply(applyGenerated(config, generated, 'append'));
  assert.deepEqual(history.current.blocks.map(block => block.id), ['input', 'process', 'output', 'ai']);
  assert.deepEqual((history.current as typeof config).custom, config.custom);
  history.apply(applyGenerated(history.current, generated, 'replace'));
  assert.equal(history.undo().blocks.length, 4);
  assert.equal(history.undo(), config);
  const independent = { ...emptyMiniProgram(), blocks: [generated.blocks[0], { ...generated.blocks[0], id: 'other' }] };
  assert.deepEqual(moveBlock(independent, 'ai', 1).config.blocks.map(block => block.id), ['other', 'ai']);
  assert.equal(changedField({ config: { label: 'A' } }, { config: { label: 'AB' } }), '.config.label');
  assert.equal(changedField({ steps: [] }, { steps: [{ op: 'trim' }] }), undefined);
  assert.equal(sameConfig(config, JSON.parse(JSON.stringify(config))), true);
});
