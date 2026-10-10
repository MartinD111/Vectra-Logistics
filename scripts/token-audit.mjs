import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Regenerates the generated section of docs/design/redesign-2026-10/TOKEN-AUDIT.md (between the
// BEGIN/END GENERATED markers) from tokens.css, contrast.generated.ts and the seeded en dictionary.
// The prototype Vectra.dc.html is UNTRUSTED DATA: it is only read as text and scanned with regexes,
// never executed, imported or rendered. Exit code is 0 in every mode.
// Optional test hooks: --prototype <file> and --out <file>.

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const argValue = (flag) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const docsDir = path.join(root, 'docs/design/redesign-2026-10');
const prototypePath = argValue('--prototype') ? path.resolve(argValue('--prototype')) : path.join(docsDir, 'Vectra.dc.html');
const auditPath = argValue('--out') ? path.resolve(argValue('--out')) : path.join(docsDir, 'TOKEN-AUDIT.md');
const tokensPath = path.join(root, 'packages/ui/src/vx/tokens.css');
const contrastPath = path.join(root, 'packages/ui/src/vx/contrast.generated.ts');
const enDir = path.join(root, 'packages/ui/src/i18n/en');

const BEGIN = '<!-- BEGIN GENERATED -->';
const END = '<!-- END GENERATED -->';
const NO_PROTOTYPE = 'n/a - prototype not supplied';
const BLOCKED_LINE = 'Status: BLOCKED - prototype Vectra.dc.html not supplied';
const GENERIC_LABELS = ['Cancel', 'Save', 'Confirm', 'OK', 'Close', 'Retry', 'Clear'];

const normalize = (text) => text.replace(/\r\n/g, '\n');
const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const prototypeExists = existsSync(prototypePath);
const prototypeText = prototypeExists ? normalize(readFileSync(prototypePath, 'utf8')) : null;

// ---------- tokens.css ----------
function parseTokens(css) {
  const fallbackStart = css.indexOf('/* BEGIN GENERATED FALLBACK');
  const lines = (fallbackStart >= 0 ? css.slice(0, fallbackStart) : css).split('\n');
  const rows = [];
  let scope = '';
  let previous = '';
  for (const line of lines) {
    const selector = /^(\S.*?)\s*\{\s*$/.exec(line);
    if (selector && !line.startsWith('/*') && !line.startsWith('@keyframes')) scope = selector[1];
    const declaration = /^\s+(--vx-[\w-]+)\s*:\s*(.+?);\s*(?:\/\*\s*(.*?)\s*\*\/)?\s*$/.exec(line);
    if (declaration) {
      const [, name, value, comment] = declaration;
      const tagSource = comment ?? (/^\s*\/\*.*\*\/\s*$/.test(previous) ? previous : '');
      const tag = /\bLOCKED\b/.test(tagSource) ? 'LOCKED' : /\bPROPOSED\b/.test(tagSource) ? 'PROPOSED' : 'DERIVED';
      rows.push({ name, value, tag, scope });
    }
    previous = line;
  }
  return rows;
}

function acceptedForTheme(row, theme, ws) {
  const dark = row.scope.startsWith('.dark');
  if (dark !== (theme === 'dark')) return false;
  return row.scope.includes(`data-ws="${ws}"`) || (ws === 'dispatcher' && /^(:root|\.dark)(,|$)/.test(row.scope));
}

function accentFg(tokenRows, theme, ws) {
  const match = tokenRows.filter((row) => row.name === '--vx-accent-fg' && acceptedForTheme(row, theme, ws));
  return match.length ? match[match.length - 1].value : 'unknown';
}

// ---------- contrast.generated.ts ----------
function parseContrast(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.includes("id: '")) continue;
    const id = /id:\s*'([^']+)'/.exec(line)?.[1];
    const theme = /theme:\s*'([^']+)'/.exec(line)?.[1];
    const ws = /ws:\s*'([^']+)'/.exec(line)?.[1];
    const ratio = /ratio:\s*([\d.]+)/.exec(line)?.[1];
    const pass = /pass:\s*(true|false)/.exec(line)?.[1];
    if (id && theme && ws && ratio) rows.push({ id, theme, ws, ratio: Number(ratio), pass: pass === 'true' });
  }
  return rows;
}

function measuredSection(tokenRows, contrastRows) {
  const out = ['### Measured ratios', ''];
  const find = (id, theme, ws) => contrastRows.find((row) => row.id === id && row.theme === theme && row.ws === ws);
  out.push('Accent vs white (informational; no minimum is asserted for white text on the accent itself, the accent-fg choice below carries the AA guarantee):', '');
  out.push('| Theme | Dispatcher accent vs #FFFFFF | Spedition accent vs #FFFFFF | Delivery accent vs #FFFFFF |', '|-------|------------------------------|-----------------------------|----------------------------|');
  for (const theme of ['light', 'dark']) {
    const cells = ['dispatcher', 'spedition', 'delivery'].map((ws) => {
      const row = find('accent-vs-white', theme, ws);
      return row ? `${row.ratio}:1` : 'missing';
    });
    out.push(`| ${theme} | ${cells.join(' | ')} |`);
  }
  out.push('', 'Chosen --vx-accent-fg and its contrast on the accent (minimum 4.5:1):', '');
  out.push('| Theme | Workspace | --vx-accent-fg | accent-fg on accent | Pass |', '|-------|-----------|----------------|---------------------|------|');
  for (const theme of ['light', 'dark']) {
    for (const ws of ['dispatcher', 'spedition', 'delivery']) {
      const row = find('accent-fg-on-accent', theme, ws);
      out.push(`| ${theme} | ${ws} | ${accentFg(tokenRows, theme, ws)} | ${row ? `${row.ratio}:1` : 'missing'} | ${row ? (row.pass ? 'yes' : 'NO') : 'n/a'} |`);
    }
  }
  const failing = contrastRows.filter((row) => !row.pass);
  out.push('', `Contrast rows parsed: ${contrastRows.length}; failing rows: ${failing.length}.`);
  return out;
}

// ---------- token table ----------
function tokenTable(tokenRows) {
  const out = ['### Token table', ''];
  out.push(`${tokenRows.length} --vx-* declarations in tokens.css (generated fallback block excluded).`, '');
  out.push('| Token | Contract value | Prototype value | Status |', '|-------|----------------|-----------------|--------|');
  for (const row of tokenRows) {
    out.push(`| \`${row.name}\` [${cell(row.scope)}] | \`${cell(row.value)}\` (${row.tag}) | ${prototypeExists ? 'see Prototype extraction' : NO_PROTOTYPE} | ${prototypeExists ? 'UNCHECKED' : 'BLOCKED'} |`);
  }
  return out;
}

// ---------- seeded en dictionary ----------
function unescapeSingle(value) {
  return value.replace(/\\(['\\])/g, '$1').replace(/\\n/g, '\n');
}

function parseSeeded() {
  const pairs = [];
  for (const file of readdirSync(enDir).filter((name) => name.endsWith('.ts') && name !== 'index.ts').sort()) {
    const text = normalize(readFileSync(path.join(enDir, file), 'utf8'));
    for (const line of text.split('\n')) {
      const match = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'\s*,?\s*$/.exec(line);
      if (match) pairs.push({ key: match[1], value: unescapeSingle(match[2]), file });
    }
  }
  return pairs;
}

// ---------- prototype extraction (text and regex only) ----------
function countMatches(text, pattern, group = 0) {
  const counts = new Map();
  for (const match of text.matchAll(pattern)) {
    const value = match[group].trim();
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function listSection(title, entries, limit = 60) {
  const out = [`#### ${title} (${entries.length} distinct)`, ''];
  if (!entries.length) out.push('None found.');
  for (const [value, count] of entries.slice(0, limit)) out.push(`- \`${cell(value)}\` x${count}`);
  if (entries.length > limit) out.push(`- ... ${entries.length - limit} more`);
  out.push('');
  return out;
}

function extractPrototype(text) {
  const out = ['### Prototype extraction', '', 'Regex scan of Vectra.dc.html read as text only (never executed).', ''];
  out.push(...listSection('Colours (#RRGGBB)', countMatches(text, /#[0-9a-fA-F]{6}\b/g)));
  out.push(...listSection('oklch values', countMatches(text, /oklch\([^)]*\)/g)));
  out.push(...listSection('font-size declarations', countMatches(text, /font-size\s*:\s*([^;}"'\n]+)/g, 1)));
  out.push(...listSection('border-radius values', countMatches(text, /border-radius\s*:\s*([^;}"'\n]+)/g, 1)));
  out.push(...listSection('box-shadow values', countMatches(text, /box-shadow\s*:\s*([^;}"'\n]+)/g, 1)));
  out.push(...listSection('@keyframes names', countMatches(text, /@keyframes\s+([\w-]+)/g, 1)));
  out.push(...listSection('font-family values', countMatches(text, /font-family\s*:\s*([^;}"\n]+)/g, 1)));
  return out;
}

function balancedBlock(text, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(openIndex + 1, i);
    }
  }
  return text.slice(openIndex + 1);
}

function decodeQuoted(value) {
  return value.replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n');
}

function prototypeCopy(text) {
  const start = /\ben\s*[:=]\s*\{/.exec(text);
  if (start) {
    const block = balancedBlock(text, start.index + start[0].length - 1);
    const dictionary = new Map();
    for (const match of block.matchAll(/(?:'([^']+)'|"([^"]+)"|([A-Za-z_][\w.]*))\s*:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) {
      dictionary.set(match[1] ?? match[2] ?? match[3], decodeQuoted(match[4] ?? match[5] ?? ''));
    }
    if (dictionary.size) return { mode: 'dictionary', dictionary, values: new Set(dictionary.values()) };
  }
  const values = new Set();
  for (const match of text.matchAll(/>([^<>{}]+)</g)) {
    const value = match[1].trim();
    if (value.length > 2) values.add(value);
  }
  for (const match of text.matchAll(/'((?:[^'\\\n]|\\.){3,})'|"((?:[^"\\\n]|\\.){3,})"/g)) {
    values.add(decodeQuoted(match[1] ?? match[2]).trim());
  }
  return { mode: 'text-nodes', dictionary: new Map(), values };
}

function copySection(seeded, copy) {
  const out = ['### Copy strings', ''];
  out.push(`${seeded.length} seeded en dictionary entries (packages/ui/src/i18n/en/*.ts).`, '');
  let differs = 0;
  if (!copy) {
    out.push('| Key | Seeded value | Prototype value | Status |', '|-----|--------------|-----------------|--------|');
    for (const pair of seeded) out.push(`| \`${pair.key}\` | ${cell(pair.value)} | ${NO_PROTOTYPE} | BLOCKED |`);
    return { lines: out, differs: 0, blocked: true };
  }
  out.push(`Prototype copy located by: ${copy.mode} (${copy.values.size} strings).`, '');
  out.push('| Key | Seeded value | Prototype value | Status |', '|-----|--------------|-----------------|--------|');
  const matchedProtoValues = new Set();
  const matchedProtoKeys = new Set();
  let match = 0;
  let missing = 0;
  for (const pair of seeded) {
    if (copy.dictionary.has(pair.key)) {
      matchedProtoKeys.add(pair.key);
      const proto = copy.dictionary.get(pair.key);
      matchedProtoValues.add(proto);
      if (proto === pair.value) {
        match += 1;
        out.push(`| \`${pair.key}\` | ${cell(pair.value)} | ${cell(proto)} | MATCH |`);
      } else {
        differs += 1;
        out.push(`| \`${pair.key}\` | ${cell(pair.value)} | ${cell(proto)} | DIFFERS |`);
      }
    } else if (copy.values.has(pair.value)) {
      matchedProtoValues.add(pair.value);
      match += 1;
      out.push(`| \`${pair.key}\` | ${cell(pair.value)} | ${cell(pair.value)} | MATCH |`);
    } else {
      missing += 1;
      out.push(`| \`${pair.key}\` | ${cell(pair.value)} | - | MISSING IN PROTOTYPE |`);
    }
  }
  out.push('', `Counts: MATCH ${match}, DIFFERS ${differs}, MISSING IN PROTOTYPE ${missing}.`, '');
  const protoOnly = [...copy.values].filter((value) => !matchedProtoValues.has(value));
  out.push(`#### Prototype-only strings (${protoOnly.length}; consumer-phase work for 97.2+ namespaces, not seeded here)`, '');
  for (const value of protoOnly.slice(0, 40)) out.push(`- ${cell(value)}`);
  if (protoOnly.length > 40) out.push(`- ... ${protoOnly.length - 40} more`);
  out.push('');
  const generic = GENERIC_LABELS.filter((label) => copy.values.has(label));
  out.push('#### Contract change requests candidates', '');
  out.push(generic.length ? `Generic labels found in the prototype (not seeded): ${generic.join(', ')}.` : 'No generic labels (Cancel, Save, Confirm, OK, Close, Retry, Clear) found in the prototype copy.');
  out.push('');
  return { lines: out, differs, blocked: false };
}

// ---------- assemble ----------
const tokenRows = parseTokens(normalize(readFileSync(tokensPath, 'utf8')));
const contrastRows = parseContrast(normalize(readFileSync(contrastPath, 'utf8')));
const seeded = parseSeeded();
const copy = prototypeExists ? prototypeCopy(prototypeText) : null;
const copyResult = copySection(seeded, copy);

const generated = [
  BEGIN,
  '',
  '> This section is generated by `node scripts/token-audit.mjs`. Do not edit it by hand.',
  '',
  ...measuredSection(tokenRows, contrastRows),
  '',
  ...tokenTable(tokenRows),
  '',
  ...(prototypeExists ? [...extractPrototype(prototypeText), ''] : []),
  ...copyResult.lines,
  END,
].join('\n');

let audit = existsSync(auditPath) ? normalize(readFileSync(auditPath, 'utf8')) : `${BLOCKED_LINE}\n\n# Token Audit\n\n## Checklist\n`;

if (audit.includes(BEGIN) && audit.includes(END)) {
  audit = audit.slice(0, audit.indexOf(BEGIN)) + generated + audit.slice(audit.indexOf(END) + END.length);
} else {
  // First run: drop the plan-02 stub table and insert the generated block before the checklist.
  audit = audit.replace(/^\| Token \|[^\n]*\n\|[-| ]+\|\n?/m, '');
  const checklist = audit.indexOf('## Checklist');
  audit = checklist >= 0 ? `${audit.slice(0, checklist)}${generated}\n\n${audit.slice(checklist)}` : `${audit.trimEnd()}\n\n${generated}\n`;
}

if (!/^## Contract change requests/m.test(audit)) {
  audit = `${audit.trimEnd()}\n\n## Contract change requests\n\nNone recorded. If the prototype uses Cancel, Save or Confirm labels, record them here as a change request; do not seed them in the dictionary.\n`;
}

const lines = audit.split('\n');
const current = lines[0] ?? '';
let status;
if (!prototypeExists) {
  status = 'BLOCKED';
  lines[0] = BLOCKED_LINE;
} else if (/^Status: BLOCKED/.test(current)) {
  status = 'RECONCILIATION PENDING';
  lines[0] = 'Status: RECONCILIATION PENDING';
} else if (/^Status: RECONCILED/.test(current)) {
  status = 'RECONCILED';
} else {
  status = 'RECONCILIATION PENDING';
  lines[0] = 'Status: RECONCILIATION PENDING';
}
writeFileSync(auditPath, `${lines.join('\n').replace(/\n*$/, '\n')}`);

if (copyResult.differs > 0 && status === 'RECONCILED') {
  console.log(`token-audit: warning, ${copyResult.differs} Copy strings rows DIFFER; RECONCILED requires zero`);
}
console.log(`token-audit: ${tokenRows.length} tokens, ${contrastRows.length} contrast rows, ${seeded.length} seeded strings`);
console.log(`token-audit: status=${status}`);
