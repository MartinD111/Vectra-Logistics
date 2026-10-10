'use strict';

// Resolver for packages/ui/src/vx/tokens.css (phase 97.1). Dev tooling only: culori is loaded
// lazily here and never reaches an app bundle.
//
// The resolver models the CSS cascade just far enough for the vx tokens:
//   - HTML level: ':root' (always) and '.dark' (dark theme only), applied by (specificity, source order)
//   - SHELL level (an element with data-ws): '[data-ws]', '[data-ws="x"]' and their '.dark' forms
//   - var() is substituted at the element where the declaration is made, and tokens not declared at
//     the shell inherit the HTML-level COMPUTED colour (so a derived token declared only on :root keeps
//     the dispatcher hue under another workspace; this is the Pitfall 2 behaviour the tests pin).

const BEGIN_MARKER = 'BEGIN GENERATED FALLBACK';
const END_MARKER = 'END GENERATED FALLBACK';
const THEMES = ['light', 'dark'];
const WORKSPACES = ['dispatcher', 'spedition', 'delivery'];
const ST_KEYS = ['open', 'assigned', 'transit', 'exception', 'delivered'];
const RISK_KEYS = ['g', 'a', 'r'];

let culoriPromise = null;

/** Loads culori: native dynamic import first, require() as the fallback. Cached. */
async function loadCulori() {
  if (!culoriPromise) {
    culoriPromise = (async () => {
      let importError;
      try {
        return await import('culori');
      } catch (error) {
        importError = error;
      }
      try {
        return require('culori');
      } catch (requireError) {
        throw new Error(
          `culori could not be loaded. import('culori'): ${importError && importError.message}; require('culori'): ${requireError && requireError.message}`,
        );
      }
    })();
    culoriPromise.catch(() => {
      culoriPromise = null;
    });
  }
  return culoriPromise;
}

// ---------- CSS text handling ----------

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Removes everything from the BEGIN marker comment through the END marker comment. */
function stripGenerated(css) {
  const begin = css.indexOf(BEGIN_MARKER);
  if (begin === -1) return css;
  const beginComment = css.lastIndexOf('/*', begin);
  const end = css.indexOf(END_MARKER, begin);
  if (end === -1) return css;
  const endCommentEnd = css.indexOf('*/', end) + 2;
  return css.slice(0, beginComment) + css.slice(endCommentEnd);
}

/** Flat list of top-level style rules; every at-rule block is skipped entirely. */
function parseTopLevelRules(css) {
  const text = stripComments(stripGenerated(css));
  const rules = [];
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
    if (depth !== 0) throw new Error(`unbalanced braces after "${prelude}"`);
    if (!prelude.startsWith('@')) {
      const body = text.slice(open + 1, j - 1);
      const declarations = body
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const idx = part.indexOf(':');
          return { name: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
        })
        .filter((d) => d.name.startsWith('--vx-'));
      rules.push({
        selectors: prelude.split(',').map((s) => s.trim()).filter(Boolean),
        declarations,
        order: rules.length,
      });
    }
    i = j;
  }
  return rules;
}

const SHELL_SELECTOR = /^(\.dark)?\s*\[data-ws(?:="([a-z-]+)")?\]$/;

/** Classifies one selector-list member. Returns null when it targets neither level. */
function classifyMember(member) {
  if (member === ':root') return { level: 'html', dark: false, ws: null, spec: 1 };
  if (member === '.dark') return { level: 'html', dark: true, ws: null, spec: 1 };
  const match = SHELL_SELECTOR.exec(member);
  if (!match) return null;
  const dark = Boolean(match[1]);
  return { level: 'shell', dark, ws: match[2] || null, spec: dark ? 2 : 1 };
}

/** Winning raw declaration per token for one cascade level. */
function cascade(rules, theme, ws) {
  const level = ws === null ? 'html' : 'shell';
  const winners = new Map();
  for (const rule of rules) {
    for (const member of rule.selectors) {
      const info = classifyMember(member);
      if (!info || info.level !== level) continue;
      if (info.dark && theme !== 'dark') continue;
      if (level === 'shell' && info.ws !== null && info.ws !== ws) continue;
      for (const decl of rule.declarations) {
        const current = winners.get(decl.name);
        if (!current || info.spec > current.spec || (info.spec === current.spec && rule.order >= current.order)) {
          winners.set(decl.name, { raw: decl.value, spec: info.spec, order: rule.order });
        }
      }
    }
  }
  return new Map([...winners].map(([name, w]) => [name, w.raw]));
}

// ---------- colour evaluation ----------

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') depth -= 1;
    else if (text[i] === separator && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

function evaluate(culori, raw, lookup) {
  const value = raw.trim();
  const varMatch = /^var\((--[\w-]+)\)$/.exec(value);
  if (varMatch) return lookup(varMatch[1]);
  if (value.startsWith('color-mix(') && value.endsWith(')')) {
    const [space, first, second] = splitTopLevel(value.slice('color-mix('.length, -1), ',');
    if (space !== 'in oklch' || first === undefined || second === undefined) {
      throw new Error(`unsupported color-mix(): ${value}`);
    }
    const firstMatch = /^(.*?)\s+([\d.]+)%$/.exec(first);
    if (!firstMatch) throw new Error(`color-mix() first stop needs a percentage: ${value}`);
    const percent = Number(firstMatch[2]);
    const a = evaluate(culori, firstMatch[1], lookup);
    const b = evaluate(culori, second, lookup);
    if (!a || !b) return undefined;
    if (second.trim() === 'transparent') {
      return { ...a, alpha: (a.alpha === undefined ? 1 : a.alpha) * (percent / 100) };
    }
    return culori.interpolate([a, b], 'oklch')(1 - percent / 100);
  }
  return culori.parse(value);
}

function buildContext(culori, rules, theme, ws) {
  const htmlRaw = cascade(rules, theme, null);
  const shellRaw = ws === null ? new Map() : cascade(rules, theme, ws);

  const htmlMemo = new Map();
  const shellMemo = new Map();

  function htmlComputed(name, stack) {
    if (htmlMemo.has(name)) return htmlMemo.get(name);
    if (!htmlRaw.has(name)) return undefined;
    if (stack.includes(`h:${name}`)) throw new Error(`var() cycle at ${name}`);
    const value = evaluate(culori, htmlRaw.get(name), (n) => htmlComputed(n, [...stack, `h:${name}`]));
    htmlMemo.set(name, value);
    return value;
  }

  function shellComputed(name, stack) {
    if (!shellRaw.has(name)) return htmlComputed(name, stack);
    if (shellMemo.has(name)) return shellMemo.get(name);
    if (stack.includes(`s:${name}`)) throw new Error(`var() cycle at ${name}`);
    const value = evaluate(culori, shellRaw.get(name), (n) => shellComputed(n, [...stack, `s:${name}`]));
    shellMemo.set(name, value);
    return value;
  }

  const names = [...new Set([...htmlRaw.keys(), ...shellRaw.keys()])];
  const colors = {};
  for (const name of names) {
    const value = ws === null ? htmlComputed(name, []) : shellComputed(name, []);
    if (value) colors[name] = value;
  }
  return {
    colors,
    declaredAtShell: [...shellRaw.keys()],
    rawHtml: Object.fromEntries(htmlRaw),
    rawShell: Object.fromEntries(shellRaw),
  };
}

/** Resolves every token for light/dark x (none | each workspace). */
async function loadVxTokens(cssText) {
  const culori = await loadCulori();
  const rules = parseTopLevelRules(cssText);
  const contexts = {};
  for (const theme of THEMES) {
    contexts[`${theme}:none`] = buildContext(culori, rules, theme, null);
    for (const ws of WORKSPACES) contexts[`${theme}:${ws}`] = buildContext(culori, rules, theme, ws);
  }
  return { contexts };
}

// ---------- contrast ----------

const tokenName = (suffix) => `--vx-${suffix}`;

/** Every text/background pair used by vx primitives. min null means informational (never fails). */
const CONTRAST_PAIRS = [
  { id: 'ink-on-surface', fg: tokenName('ink'), bg: tokenName('surface'), min: 4.5, scope: 'theme' },
  { id: 'ink-on-canvas', fg: tokenName('ink'), bg: tokenName('canvas'), min: 4.5, scope: 'theme' },
  { id: 'ink-2-on-surface', fg: tokenName('ink-2'), bg: tokenName('surface'), min: 4.5, scope: 'theme' },
  { id: 'ink-2-on-canvas', fg: tokenName('ink-2'), bg: tokenName('canvas'), min: 4.5, scope: 'theme' },
  { id: 'ink-3-on-surface', fg: tokenName('ink-3'), bg: tokenName('surface'), min: 3, scope: 'theme' },
  { id: 'accent-fg-on-accent', fg: tokenName('accent-fg'), bg: tokenName('accent'), min: 4.5, scope: 'ws' },
  { id: 'accent-on-surface', fg: tokenName('accent'), bg: tokenName('surface'), min: 4.5, scope: 'ws' },
  { id: 'accent-on-canvas', fg: tokenName('accent'), bg: tokenName('canvas'), min: 4.5, scope: 'ws' },
  { id: 'ink-on-accent-soft', fg: tokenName('ink'), bg: tokenName('accent-soft'), min: 4.5, scope: 'ws' },
  { id: 'danger-fg-on-danger', fg: tokenName('danger-fg'), bg: tokenName('danger'), min: 4.5, scope: 'theme' },
  { id: 'danger-on-surface', fg: tokenName('danger'), bg: tokenName('surface'), min: 3, scope: 'theme' },
  ...ST_KEYS.flatMap((k) => [
    { id: `st-${k}-fg-on-st-${k}-bg`, fg: tokenName(`st-${k}-fg`), bg: tokenName(`st-${k}-bg`), min: 4.5, scope: 'theme' },
    { id: `st-${k}-dot-on-surface`, fg: tokenName(`st-${k}-dot`), bg: tokenName('surface'), min: 3, scope: 'theme' },
  ]),
  ...RISK_KEYS.flatMap((k) => [
    { id: `risk-${k}-fg-on-risk-${k}-bg`, fg: tokenName(`risk-${k}-fg`), bg: tokenName(`risk-${k}-bg`), min: 4.5, scope: 'theme' },
    { id: `risk-${k}-dot-on-surface`, fg: tokenName(`risk-${k}-dot`), bg: tokenName('surface'), min: 3, scope: 'theme' },
  ]),
  { id: 'accent-vs-white', fg: tokenName('accent'), bg: '#FFFFFF', min: null, scope: 'ws' },
];

const clamp01 = (n) => Math.min(1, Math.max(0, n));

/** Gamut-mapped sRGB with alpha, for any culori colour. */
function toSrgb(culori, color) {
  const mapped = color.mode === 'oklch' ? culori.clampChroma(color, 'oklch') : color;
  const rgb = culori.converter('rgb')(mapped);
  return { r: clamp01(rgb.r), g: clamp01(rgb.g), b: clamp01(rgb.b), alpha: rgb.alpha === undefined ? 1 : rgb.alpha };
}

function compositeOver(top, base) {
  const a = top.alpha;
  return {
    r: a * top.r + (1 - a) * base.r,
    g: a * top.g + (1 - a) * base.g,
    b: a * top.b + (1 - a) * base.b,
    alpha: 1,
  };
}

function resolveOperand(culori, ctx, ref) {
  const color = ref.startsWith('#') ? culori.parse(ref) : ctx.colors[ref];
  if (!color) throw new Error(`token ${ref} is not defined in the resolved context`);
  return toSrgb(culori, color);
}

/** Contrast rows for both themes; ws-scoped pairs get one row per workspace. */
async function computeContrastRows(tokens) {
  const culori = await loadCulori();
  const rows = [];
  for (const theme of THEMES) {
    for (const pair of CONTRAST_PAIRS) {
      const targets = pair.scope === 'ws' ? WORKSPACES : ['-'];
      for (const ws of targets) {
        const ctx = tokens.contexts[`${theme}:${ws === '-' ? 'none' : ws}`];
        const surface = resolveOperand(culori, ctx, tokenName('surface'));
        let bg = resolveOperand(culori, ctx, pair.bg);
        if (bg.alpha < 1) bg = compositeOver(bg, surface);
        let fg = resolveOperand(culori, ctx, pair.fg);
        if (fg.alpha < 1) fg = compositeOver(fg, bg);
        const raw = culori.wcagContrast(
          { mode: 'rgb', r: fg.r, g: fg.g, b: fg.b },
          { mode: 'rgb', r: bg.r, g: bg.g, b: bg.b },
        );
        rows.push({
          theme,
          ws,
          id: pair.id,
          fg: pair.fg,
          bg: pair.bg,
          // Floored so a ratio that rounds up to the minimum can never display as passing.
          ratio: Math.floor(raw * 100) / 100,
          min: pair.min,
          pass: pair.min === null ? true : raw >= pair.min,
        });
      }
    }
  }
  return rows;
}

// ---------- generated outputs ----------

const NEEDS_FALLBACK = /oklch\(|color-mix\(/;

function formatSrgb(culori, color) {
  const rgb = toSrgb(culori, color);
  if (rgb.alpha >= 1) return culori.formatHex({ mode: 'rgb', r: rgb.r, g: rgb.g, b: rgb.b }).toUpperCase();
  const byte = (n) => Math.round(n * 255);
  const alpha = Math.round(rgb.alpha * 1000) / 1000;
  return `rgba(${byte(rgb.r)}, ${byte(rgb.g)}, ${byte(rgb.b)}, ${alpha})`;
}

/** The '@supports not (color: oklch(0 0 0))' block with every oklch/color-mix token as plain sRGB. */
async function buildFallbackBlock(tokens, cssText) {
  const culori = await loadCulori();
  const fileOrder = [];
  for (const rule of parseTopLevelRules(cssText)) {
    for (const decl of rule.declarations) if (!fileOrder.includes(decl.name)) fileOrder.push(decl.name);
  }
  const rank = (name) => fileOrder.indexOf(name);

  function emit(selector, ctx, raws, names) {
    const lines = names
      .filter((name) => NEEDS_FALLBACK.test(raws[name]) && ctx.colors[name])
      .sort((a, b) => rank(a) - rank(b))
      .map((name) => `    ${name}: ${formatSrgb(culori, ctx.colors[name])};`);
    return lines.length ? `  ${selector} {\n${lines.join('\n')}\n  }` : null;
  }

  const rules = [];
  const light = tokens.contexts['light:none'];
  const dark = tokens.contexts['dark:none'];
  rules.push(emit(':root', light, light.rawHtml, Object.keys(light.rawHtml)));
  rules.push(emit('.dark', dark, dark.rawHtml, Object.keys(dark.rawHtml)));
  for (const ws of WORKSPACES) {
    const ctx = tokens.contexts[`light:${ws}`];
    rules.push(emit(`[data-ws="${ws}"]`, ctx, ctx.rawShell, ctx.declaredAtShell));
  }
  for (const ws of WORKSPACES) {
    const ctx = tokens.contexts[`dark:${ws}`];
    rules.push(emit(`.dark [data-ws="${ws}"], .dark[data-ws="${ws}"]`, ctx, ctx.rawShell, ctx.declaredAtShell));
  }
  return `@supports not (color: oklch(0 0 0)) {\n${rules.filter(Boolean).join('\n')}\n}`;
}

const quote = (text) => `'${text}'`;

/** TypeScript module consumed by the dev gallery; one row object per line so scripts can regex-parse it. */
function buildContrastModule(rows) {
  const lines = rows.map(
    (r) =>
      `  { id: ${quote(r.id)}, theme: ${quote(r.theme)}, ws: ${quote(r.ws)}, fg: ${quote(r.fg)}, bg: ${quote(r.bg)}, ratio: ${r.ratio}, min: ${r.min === null ? 'null' : r.min}, pass: ${r.pass} },`,
  );
  return [
    '// GENERATED by scripts/gen-vx-fallbacks.mjs - do not edit',
    '',
    'export interface VxContrastRow {',
    "  theme: 'light' | 'dark';",
    "  ws: 'dispatcher' | 'spedition' | 'delivery' | '-';",
    '  id: string;',
    '  fg: string;',
    '  bg: string;',
    '  ratio: number;',
    '  min: number | null;',
    '  pass: boolean;',
    '}',
    '',
    'export const CONTRAST_ROWS: readonly VxContrastRow[] = [',
    ...lines,
    '];',
    '',
  ].join('\n');
}

/** Returns the regenerated tokens.css text (only the marker block changes) and contrast.generated.ts text. */
async function buildOutputs(cssText) {
  const css = cssText.replace(/\r\n/g, '\n');
  const begin = css.indexOf(BEGIN_MARKER);
  const end = css.indexOf(END_MARKER);
  if (begin === -1 || end === -1) throw new Error('tokens.css is missing the generated fallback markers');
  const beginCommentEnd = css.indexOf('*/', begin) + 2;
  const endCommentStart = css.lastIndexOf('/*', end);
  const tokens = await loadVxTokens(css);
  const block = await buildFallbackBlock(tokens, css);
  const rows = await computeContrastRows(tokens);
  return {
    css: `${css.slice(0, beginCommentEnd)}\n${block}\n${css.slice(endCommentStart)}`,
    contrastModule: buildContrastModule(rows),
  };
}

module.exports = {
  BEGIN_MARKER,
  END_MARKER,
  CONTRAST_PAIRS,
  loadCulori,
  loadVxTokens,
  computeContrastRows,
  buildFallbackBlock,
  buildContrastModule,
  buildOutputs,
  parseTopLevelRules,
  stripGenerated,
};
