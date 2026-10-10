import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

interface VxOutputs {
  css: string;
  contrastModule: string;
}
interface VxTokensModule {
  buildOutputs: (css: string) => Promise<VxOutputs>;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const vx = require('../../../../scripts/lib/vx-tokens.cjs') as VxTokensModule;

const normalize = (text: string): string => text.replace(/\r\n/g, '\n');
const read = (file: string): string => normalize(readFileSync(path.join(__dirname, file), 'utf8'));

const BEGIN = 'BEGIN GENERATED FALLBACK';
const END = 'END GENERATED FALLBACK';

function fallbackBlock(css: string): string {
  const beginEnd = css.indexOf('*/', css.indexOf(BEGIN)) + 2;
  const endStart = css.lastIndexOf('/*', css.indexOf(END));
  return css.slice(beginEnd, endStart).trim();
}

test('the committed tokens.css and contrast.generated.ts match freshly generated output', async () => {
  const outputs = await vx.buildOutputs(read('tokens.css'));
  assert.equal(normalize(outputs.css), read('tokens.css'), 'tokens.css fallback block is stale; run node scripts/gen-vx-fallbacks.mjs');
  assert.equal(
    normalize(outputs.contrastModule),
    read('contrast.generated.ts'),
    'contrast.generated.ts is stale; run node scripts/gen-vx-fallbacks.mjs',
  );
});

test('the fallback block is an @supports not oklch rule with no oklch( or color-mix( text', () => {
  const block = fallbackBlock(read('tokens.css'));
  assert.ok(block.startsWith('@supports not (color: oklch(0 0 0))'), 'block must start with the @supports condition');
  const inner = block.replace('@supports not (color: oklch(0 0 0))', '');
  assert.ok(!inner.includes('oklch('), 'oklch( found inside the fallback block');
  assert.ok(!inner.includes('color-mix('), 'color-mix( found inside the fallback block');
});

test('the fallback block declares accent for :root, .dark and every data-ws, and accent-soft per workspace', () => {
  const block = fallbackBlock(read('tokens.css'));
  const ruleFor = (selector: string): string => {
    const start = block.indexOf(selector);
    assert.ok(start > -1, `no fallback rule for ${selector}`);
    return block.slice(start, block.indexOf('}', start));
  };
  assert.ok(ruleFor(':root {').includes('--vx-accent:'), ':root accent missing');
  assert.ok(ruleFor('.dark {').includes('--vx-accent:'), '.dark accent missing');
  for (const ws of ['dispatcher', 'spedition', 'delivery']) {
    const light = ruleFor(`[data-ws="${ws}"] {`);
    assert.ok(light.includes('--vx-accent:'), `${ws} accent missing`);
    assert.ok(light.includes('--vx-accent-soft:'), `${ws} accent-soft missing`);
    const dark = ruleFor(`.dark [data-ws="${ws}"], .dark[data-ws="${ws}"] {`);
    assert.ok(dark.includes('--vx-accent:'), `dark ${ws} accent missing`);
    assert.ok(dark.includes('--vx-accent-soft:'), `dark ${ws} accent-soft missing`);
  }
});

test('generation is deterministic', async () => {
  const first = await vx.buildOutputs(read('tokens.css'));
  const second = await vx.buildOutputs(first.css);
  assert.equal(second.css, first.css);
  assert.equal(second.contrastModule, first.contrastModule);
});

test('contrast.generated.ts exports CONTRAST_ROWS with the delivery accent-vs-white row in both themes', () => {
  const source = read('contrast.generated.ts');
  assert.ok(source.includes('export const CONTRAST_ROWS'), 'CONTRAST_ROWS export missing');
  assert.ok(source.includes('export interface VxContrastRow'), 'VxContrastRow export missing');
  for (const theme of ['light', 'dark']) {
    const pattern = new RegExp(`id: 'accent-vs-white', theme: '${theme}', ws: 'delivery'`);
    assert.ok(pattern.test(source), `accent-vs-white delivery row missing for ${theme}`);
  }
});
