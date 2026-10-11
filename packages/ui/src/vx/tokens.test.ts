import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Structural assertions over the text of tokens.css. The CSS is read with fs and parsed by hand;
// it is never imported (the ts-node test runner has no CSS loader).

interface Rule {
  selectors: string[];
  body: string;
  atRule?: string;
}

interface Declaration {
  name: string;
  value: string;
}

const BEGIN_MARKER = 'BEGIN GENERATED FALLBACK';
const END_MARKER = 'END GENERATED FALLBACK';

// Radii are theme-independent, so they are declared once (light context) and not repeated under .dark.
// This exemption must not grow silently: the test below pins it to exactly these five names.
const LIGHT_ONLY_TOKENS = ['r-sm', 'r-md', 'r-lg', 'r-xl', 'r-full'];

const STATUS_KEYS = ['open', 'assigned', 'transit', 'exception', 'delivered'];
const RISK_KEYS = ['g', 'a', 'r'];

const REQUIRED_TOKENS: string[] = [
  'canvas', 'surface', 'surface-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-strong',
  'danger', 'danger-fg', 'scrim', 'accent', 'accent-fg', 'accent-soft',
  'r-sm', 'r-md', 'r-lg', 'r-xl', 'r-full', 'sh-1', 'sh-2',
  ...STATUS_KEYS.flatMap((k) => [`st-${k}-fg`, `st-${k}-bg`, `st-${k}-dot`]),
  ...RISK_KEYS.flatMap((k) => [`risk-${k}-fg`, `risk-${k}-bg`, `risk-${k}-dot`]),
];

const EXPECTED_KEYFRAMES = ['vxFadeIn', 'vxSlideUp', 'vxSlideInRight', 'vxScaleIn', 'vxPulse', 'vxShimmer', 'vxSpin', 'vxSheetUp'];

function loadCss(): string {
  return readFileSync(path.join(__dirname, 'tokens.css'), 'utf8');
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Brace-depth scanner. Returns flat rules; children of @media/@supports carry atRule. @keyframes bodies are skipped. */
function parseRules(css: string, atRule?: string): Rule[] {
  const text = atRule === undefined ? stripComments(css) : css;
  const rules: Rule[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open === -1) break;
    const prelude = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth += 1;
      else if (text[j] === '}') depth -= 1;
      j += 1;
    }
    assert.equal(depth, 0, `unbalanced braces after "${prelude}"`);
    const inner = text.slice(open + 1, j - 1);
    if (prelude.startsWith('@keyframes')) {
      // collected separately by regex
    } else if (prelude.startsWith('@')) {
      rules.push(...parseRules(inner, prelude));
    } else {
      rules.push({ selectors: prelude.split(',').map((s) => s.trim()).filter(Boolean), body: inner, atRule });
    }
    i = j;
  }
  return rules;
}

function declarations(rule: Rule): Declaration[] {
  return rule.body
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(':');
      return { name: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
    });
}

/** Splits the css at the BEGIN marker comment: rules before it are asserted on, the remainder is checked separately. */
function analyze(css: string) {
  const beginIdx = css.indexOf(BEGIN_MARKER);
  assert.ok(beginIdx > -1, 'BEGIN GENERATED FALLBACK marker is missing');
  const beginComment = css.lastIndexOf('/*', beginIdx);
  const beginCommentEnd = css.indexOf('*/', beginIdx) + 2;
  const endIdx = css.indexOf(END_MARKER);
  assert.ok(endIdx > -1, 'END GENERATED FALLBACK marker is missing');
  const endComment = css.lastIndexOf('/*', endIdx);
  const endCommentEnd = css.indexOf('*/', endIdx) + 2;
  return {
    before: css.slice(0, beginComment),
    between: stripComments(css.slice(beginCommentEnd, endComment)).trim(),
    after: css.slice(endCommentEnd),
    rules: parseRules(css.slice(0, beginComment)),
  };
}

const isDarkRule = (rule: Rule): boolean => rule.selectors.some((s) => s.includes('.dark'));
const lightRules = (rules: Rule[]): Rule[] => rules.filter((r) => !r.atRule && !isDarkRule(r));
const darkRules = (rules: Rule[]): Rule[] => rules.filter((r) => !r.atRule && isDarkRule(r));
const declaredNames = (rules: Rule[]): Set<string> =>
  new Set(rules.flatMap((r) => declarations(r)).map((d) => d.name));
const valueOf = (rules: Rule[], name: string): string | undefined =>
  rules.flatMap((r) => declarations(r)).find((d) => d.name === name)?.value;

test('the light-only exemption list contains exactly the five radius tokens', () => {
  assert.deepEqual([...LIGHT_ONLY_TOKENS].sort(), ['r-full', 'r-lg', 'r-md', 'r-sm', 'r-xl']);
});

test('every required token is declared in the light context', () => {
  const names = declaredNames(lightRules(analyze(loadCss()).rules));
  const missing = REQUIRED_TOKENS.filter((t) => !names.has(`--vx-${t}`));
  assert.deepEqual(missing, []);
});

test('every required token except the radii is also declared in a .dark rule', () => {
  const names = declaredNames(darkRules(analyze(loadCss()).rules));
  const missing = REQUIRED_TOKENS.filter((t) => !LIGHT_ONLY_TOKENS.includes(t) && !names.has(`--vx-${t}`));
  assert.deepEqual(missing, []);
});

test('only --vx- custom properties are declared so legacy tokens are never redefined', () => {
  const { rules } = analyze(loadCss());
  const foreign = [...declaredNames(rules)].filter((n) => n.startsWith('--') && !n.startsWith('--vx-'));
  assert.deepEqual(foreign, []);
});

test('the locked ink and canvas hex values are used in the light block', () => {
  const light = lightRules(analyze(loadCss()).rules);
  assert.equal(valueOf(light, '--vx-ink')?.toUpperCase(), '#0E1726');
  assert.equal(valueOf(light, '--vx-canvas')?.toUpperCase(), '#F5F6F8');
});

test('the dark theme swaps the locked values so canvas is #0E1726 and ink is #F5F6F8', () => {
  const dark = darkRules(analyze(loadCss()).rules);
  assert.equal(valueOf(dark, '--vx-canvas')?.toUpperCase(), '#0E1726');
  assert.equal(valueOf(dark, '--vx-ink')?.toUpperCase(), '#F5F6F8');
});

test('accent-derived declarations only live in rules whose selector list contains [data-ws]', () => {
  const { rules } = analyze(loadCss());
  const offenders = rules
    .filter((r) => !r.atRule)
    .filter((r) => declarations(r).some((d) => d.value.includes('var(--vx-accent)')))
    .filter((r) => !r.selectors.some((s) => s.includes('[data-ws]')));
  assert.deepEqual(offenders.map((r) => r.selectors.join(', ')), []);
  const derived = rules.filter((r) => declarations(r).some((d) => d.value.includes('var(--vx-accent)')));
  assert.ok(derived.length >= 2, 'expected a light and a dark derived accent rule');
  assert.ok(derived.some(isDarkRule), 'dark derived accent rule is missing');
  assert.ok(derived.some((r) => !isDarkRule(r)), 'light derived accent rule is missing');
});

for (const [ws, hue] of [['dispatcher', 245], ['spedition', 295], ['delivery', 40]] as const) {
  test(`the ${ws} workspace accent is an oklch colour with hue ${hue} in the light context`, () => {
    const rule = lightRules(analyze(loadCss()).rules).find(
      (r) => r.selectors.some((s) => s.includes(`[data-ws="${ws}"]`)) && declarations(r).some((d) => d.name === '--vx-accent'),
    );
    assert.ok(rule, `no light accent rule for ${ws}`);
    const value = declarations(rule).find((d) => d.name === '--vx-accent')?.value ?? '';
    const match = /^oklch\(\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s*\)$/.exec(value);
    assert.ok(match, `accent for ${ws} is not an oklch() value: ${value}`);
    assert.equal(Number(match[1]), hue);
  });
}

test('the file contains no @layer, @apply, @tailwind or theme( usage outside comments', () => {
  const stripped = stripComments(loadCss());
  for (const forbidden of ['@layer', '@apply', '@tailwind', 'theme(']) {
    assert.ok(!stripped.includes(forbidden), `${forbidden} must not appear in tokens.css`);
  }
});

test('the set of keyframes is exactly the eight vx animations', () => {
  const names = [...stripComments(loadCss()).matchAll(/@keyframes\s+(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...names].sort(), [...EXPECTED_KEYFRAMES].sort());
});

test('a prefers-reduced-motion block targets every animate-vx class', () => {
  const rule = parseRules(loadCss()).find(
    (r) => r.atRule?.includes('prefers-reduced-motion: reduce') && r.selectors.includes('[class*="animate-vx-"]'),
  );
  assert.ok(rule, 'reduced-motion rule for [class*="animate-vx-"] is missing');
});

test('a coarse-pointer media block defines the .vx-touch minimum target size', () => {
  const rule = parseRules(loadCss()).find(
    (r) => r.atRule?.includes('(pointer: coarse), (max-width: 639px)') && r.selectors.includes('.vx-touch'),
  );
  assert.ok(rule, '.vx-touch rule inside the coarse-pointer media block is missing');
});

test('the generated fallback markers each appear once and form the last block of the file', () => {
  const css = loadCss();
  assert.equal(css.split(BEGIN_MARKER).length - 1, 1);
  assert.equal(css.split(END_MARKER).length - 1, 1);
  const { before, after } = analyze(css);
  assert.ok(css.indexOf(BEGIN_MARKER) < css.indexOf(END_MARKER));
  assert.equal(after.trim(), '', 'nothing may follow the END marker');
  assert.ok(parseRules(before).length > 0, 'all rules must come before the BEGIN marker');
});

test('the text between the fallback markers is empty or a nested @supports not oklch block', () => {
  const { between } = analyze(loadCss());
  assert.ok(
    between === '' || between.startsWith('@supports not (color: oklch(0 0 0))'),
    `unexpected content between fallback markers: ${between.slice(0, 60)}`,
  );
});

test('at least one value is tagged PROPOSED', () => {
  assert.ok(loadCss().includes('/* PROPOSED'));
});

test('dark rules are declared after the light rules', () => {
  const rules = analyze(loadCss()).rules.filter((r) => !r.atRule);
  const firstRoot = rules.findIndex((r) => r.selectors.some((s) => s.includes(':root')));
  const lastDark = rules.map((r, i) => (r.selectors.some((s) => s.startsWith('.dark')) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
  const firstDark = rules.findIndex(isDarkRule);
  const lastLight = rules.map((r, i) => (isDarkRule(r) ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
  assert.ok(firstRoot > -1 && lastDark > firstRoot, 'last .dark rule must come after the first :root rule');
  assert.ok(firstDark > lastLight, 'every light rule must come before the first .dark rule');
});

test('tolerates a filled fallback block', () => {
  const base = ':root { --vx-canvas: #F5F6F8; }\n.dark { --vx-canvas: #0E1726; }\n';
  const filled =
    `${base}/* BEGIN GENERATED FALLBACK (x) - do not edit by hand */\n` +
    '@supports not (color: oklch(0 0 0)) { :root { --vx-accent: #123456; } .dark { --vx-accent: #654321; } }\n' +
    '/* END GENERATED FALLBACK */\n';
  const all = parseRules(filled);
  assert.equal(all.length, 4);
  assert.ok(all.slice(2).every((r) => r.atRule?.startsWith('@supports not')));
  const analysis = analyze(filled);
  assert.equal(analysis.rules.length, 2, 'fallback children must not leak into the top-level rules');
  assert.ok(analysis.between.startsWith('@supports not (color: oklch(0 0 0))'));
  assert.equal(analysis.after.trim(), '');
  const rules = analysis.rules;
  assert.ok(rules.findIndex((r) => r.selectors.includes('.dark')) > rules.findIndex((r) => r.selectors.includes(':root')));
});
