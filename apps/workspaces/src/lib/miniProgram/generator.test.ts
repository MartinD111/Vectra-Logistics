import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCK_REGISTRY } from './blocks';
import { parseGeneratedConfig } from './generator';
import { parseGeneratedManifest } from './plugins/aiGenerator';

test('all builtin factory shapes remain accepted', () => {
  for (const definition of BLOCK_REGISTRY) {
    if (['lookup', 'workbook'].includes(definition.kind)) continue; // Requires two real earlier sources; covered by lookup integration tests.
    const result = parseGeneratedConfig(JSON.stringify({ blocks: [definition.create()] }));
    assert.equal(result.ok, true, result.error);
  }
});
test('braces, quotes and escapes inside JSON strings do not truncate responses', () => {
  const raw = JSON.stringify({ meta: { title: 'Example } "quoted" \\ { end' }, blocks: [{ kind: 'text', html: 'a } b' }] });
  assert.equal(parseGeneratedConfig(`Here is the program: ${raw}`).ok, true);
  assert.equal(parseGeneratedManifest(JSON.stringify({ logic: { source: 'return "}";' } })).ok, true);
});
test('null blocks and invalid nested fields fail safely', () => {
  for (const block of [null, [], { kind: 'transform', steps: 'bad' }, { kind: 'file-input', accept: null },
    { kind: 'form', fields: [{ key: 'x', label: 'X', type: 'made-up' }] },
    { kind: 'transform', steps: [{ op: 'computed', left: 'a', right: 'b', into: 'c', operator: 'invalid' }] },
    { kind: 'table', maxHeight: -10 }]) {
    assert.equal(parseGeneratedConfig(JSON.stringify({ blocks: [block] })).ok, false);
  }
});
test('optional fields survive and generated steps receive IDs', () => {
  const result = parseGeneratedConfig(JSON.stringify({ blocks: [{ kind: 'transform', steps: [{ op: 'trim', column: 'x' }] }, { kind: 'table', maxHeight: 420 }] }));
  assert.equal(result.ok, true, result.error);
  const [transform, table] = result.config!.blocks;
  assert.ok(transform.kind === 'transform' && transform.steps[0].id);
  assert.ok(table.kind === 'table' && table.maxHeight === 420);
});
test('data sources must refer backwards, never silently switch datasets', () => {
  const good = parseGeneratedConfig(JSON.stringify({ blocks: [{ kind: 'file-input' }, { kind: 'table', dataSource: { blockId: '0' } }] }));
  assert.equal(good.ok, true, good.error);
  for (const reference of ['1', '-1', '9', 'bad']) assert.equal(parseGeneratedConfig(JSON.stringify({ blocks: [{ kind: 'table', dataSource: { blockId: reference } }] })).ok, false);
});
