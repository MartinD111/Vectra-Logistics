import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// File-text assertions over the three root layouts and next.config.mjs files. Nothing is imported
// (no CSS/TSX loaders in the ts-node test runner); the files are read as text.

const ROOT = path.resolve(__dirname, '../../../..');

interface AppSpec {
  name: string;
  bodyClasses: string;
  lang?: string;
}

const APPS: AppSpec[] = [
  { name: 'workspaces', bodyClasses: 'workspace-app min-h-screen flex flex-col' },
  { name: 'cmr', bodyClasses: 'h-dvh overflow-hidden flex flex-col', lang: 'sl' },
  { name: 'marketplace', bodyClasses: 'min-h-screen flex flex-col' },
];

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function openingTag(src: string, tag: string): string {
  const match = new RegExp(`<${tag}\\b[^>]*>`, 's').exec(src);
  // The className attribute contains template literals with braces but no '>' characters.
  assert.ok(match, `<${tag}> opening tag not found`);
  return match[0];
}

for (const app of APPS) {
  const layoutPath = `apps/${app.name}/src/app/layout.tsx`;
  const configPath = `apps/${app.name}/next.config.mjs`;

  test(`${app.name} layout imports Geist Sans and Geist Mono`, () => {
    const src = read(layoutPath);
    assert.ok(src.includes("from 'geist/font/sans'"), 'missing geist/font/sans import');
    assert.ok(src.includes("from 'geist/font/mono'"), 'missing geist/font/mono import');
  });

  test(`${app.name} layout no longer uses Inter`, () => {
    const src = read(layoutPath);
    assert.ok(!src.includes('next/font/google'), 'next/font/google still imported');
    const code = stripComments(src);
    const forbidden = [/\bInter\s*\(/, /\binter\.(className|variable)\b/, /\{\s*Inter\s*\}/, /\bconst\s+inter\b/];
    for (const pattern of forbidden) {
      assert.ok(!pattern.test(code), `Inter reference matched ${pattern}`);
    }
  });

  test(`${app.name} html carries the font variables and suppressHydrationWarning`, () => {
    const html = openingTag(read(layoutPath), 'html');
    assert.ok(html.includes('GeistSans.variable'), 'html missing GeistSans.variable');
    assert.ok(html.includes('GeistMono.variable'), 'html missing GeistMono.variable');
    assert.ok(html.includes('suppressHydrationWarning'), 'html missing suppressHydrationWarning');
    if (app.lang) assert.ok(html.includes(`lang="${app.lang}"`), `html missing lang="${app.lang}"`);
  });

  test(`${app.name} body has no font classes and keeps its app classes`, () => {
    const body = openingTag(read(layoutPath), 'body');
    assert.ok(!body.includes('GeistSans'), 'body references GeistSans');
    assert.ok(!body.includes('GeistMono'), 'body references GeistMono');
    assert.ok(!body.includes('.className'), 'body references a font .className');
    assert.ok(body.includes(app.bodyClasses), `body lost classes: ${app.bodyClasses}`);
  });

  test(`${app.name} next.config.mjs transpiles geist`, () => {
    const cfg = read(configPath);
    const match = /transpilePackages:\s*\[([^\]]*)\]/.exec(cfg);
    assert.ok(match, 'transpilePackages not found');
    assert.ok(match[1].includes("'geist'"), "transpilePackages missing 'geist'");
  });

  test(`${app.name} package.json pins geist exactly`, () => {
    const pkg = JSON.parse(read(`apps/${app.name}/package.json`)) as { dependencies: Record<string, string> };
    assert.equal(pkg.dependencies.geist, '1.7.2');
  });
}
