import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

interface ContrastRow {
  theme: 'light' | 'dark';
  ws: string;
  id: string;
  fg: string;
  bg: string;
  ratio: number;
  min: number | null;
  pass: boolean;
}
interface VxTokensModule {
  loadVxTokens: (css: string) => Promise<unknown>;
  computeContrastRows: (tokens: unknown) => Promise<ContrastRow[]>;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const vx = require('../../../../scripts/lib/vx-tokens.cjs') as VxTokensModule;

async function rows(): Promise<ContrastRow[]> {
  const css = readFileSync(path.join(__dirname, 'tokens.css'), 'utf8');
  return vx.computeContrastRows(await vx.loadVxTokens(css));
}

test('every text/background pair meets WCAG AA in both themes for all three accents', async () => {
  const failing = (await rows()).filter((r) => !r.pass);
  assert.deepEqual(
    failing.map((r) => `${r.theme} ${r.ws} ${r.id} ${r.ratio}<${String(r.min)}`),
    [],
  );
});

test('accent pairs are measured for every theme and workspace', async () => {
  const all = await rows();
  for (const id of ['accent-fg-on-accent', 'accent-on-surface', 'accent-on-canvas']) {
    const matching = all.filter((r) => r.id === id);
    assert.equal(matching.length, 6, `${id} should have 2 themes x 3 workspaces rows`);
  }
});

test('the delivery accent against white is measured, not assumed', async (t) => {
  const all = await rows();
  for (const theme of ['light', 'dark'] as const) {
    const row = all.find((r) => r.id === 'accent-vs-white' && r.ws === 'delivery' && r.theme === theme);
    assert.ok(row, `accent-vs-white delivery row missing for ${theme}`);
    assert.equal(typeof row.ratio, 'number');
    assert.equal(row.min, null);
    t.diagnostic(`delivery accent vs #FFFFFF (${theme}): ${row.ratio}:1`);
  }
});
