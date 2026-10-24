import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LookupBlock } from '../../lib/miniProgram/blocks';

test('match summary reports fresh statuses and clears old counts on reload or failure', () => {
  const loader = Module as unknown as { _load: (name: string, ...args: unknown[]) => unknown };
  const original = loader._load;
  const rt = { result: { outputOf: {} as Record<string, Record<string, unknown>[]> }, busy: false, error: null as string | null };
  try {
    loader._load = function (name, ...args) {
      return name === '@/lib/miniProgram/runtime' ? { useRuntime: () => rt } : original.call(this, name, ...args);
    };
    const { LookupView } = require('./LookupView') as typeof import('./LookupView');
    const block = { id: 'match', kind: 'lookup', label: 'Loading plan', statusColumn: 'status' } as LookupBlock;
    const render = () => renderToStaticMarkup(<LookupView block={block} />);
    assert.match(render(), /Load both inputs/);
    rt.result.outputOf.match = [{ status: 'matched' }, { status: 'unmatched' }, { status: 'empty-key' }];
    assert.match(render(), /1 matched.*2 unmatched/);
    delete rt.result.outputOf.match;
    rt.busy = true;
    assert.match(render(), /Matching data/);
    assert.doesNotMatch(render(), /1 matched/);
    rt.busy = false;
    rt.error = 'Duplicate reference key at row 4.';
    assert.match(render(), /Duplicate reference key/);
  } finally { loader._load = original; }
});
