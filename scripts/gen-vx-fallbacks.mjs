import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Regenerates the sRGB fallback block inside packages/ui/src/vx/tokens.css and
// packages/ui/src/vx/contrast.generated.ts. Pass --check to write nothing and exit 1 when stale.

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const { buildOutputs } = require('./lib/vx-tokens.cjs');

const cssPath = path.join(root, 'packages/ui/src/vx/tokens.css');
const contrastPath = path.join(root, 'packages/ui/src/vx/contrast.generated.ts');
const check = process.argv.includes('--check');
const normalize = (text) => text.replace(/\r\n/g, '\n');

function readIfExists(file) {
  try {
    return normalize(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

const currentCss = normalize(readFileSync(cssPath, 'utf8'));
const outputs = await buildOutputs(currentCss);
const targets = [
  { file: cssPath, current: currentCss, next: outputs.css },
  { file: contrastPath, current: readIfExists(contrastPath), next: outputs.contrastModule },
];

let stale = false;
for (const target of targets) {
  const name = path.relative(root, target.file).split(path.sep).join('/');
  if (target.current === target.next) continue;
  stale = true;
  if (check) {
    console.error(`stale: ${name} (run node scripts/gen-vx-fallbacks.mjs)`);
  } else {
    writeFileSync(target.file, target.next);
    console.log(`wrote ${name}`);
  }
}
if (check && stale) process.exit(1);
if (!stale) console.log(check ? 'vx fallbacks are in sync' : 'vx fallbacks already up to date');
