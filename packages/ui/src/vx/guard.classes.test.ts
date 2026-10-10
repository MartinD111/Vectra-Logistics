import assert from 'node:assert/strict';
import test from 'node:test';
import { listVxSources, type ScannedSource } from './sourceScan';

interface Rule {
  id: string;
  description: string;
  patterns: RegExp[];
  /** Strip comments before matching (class-name rules); string literals are kept. */
  stripComments: boolean;
  appliesTo: (file: string) => boolean;
  fires: string[];
  clean: string[];
}

const COMMENT_OR_STRING = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

function stripComments(text: string): string {
  return text.replace(COMMENT_OR_STRING, (match, literal: string | undefined) => (literal !== undefined ? match : ' '));
}

const everywhere = (): boolean => true;
const vxOnly = (file: string): boolean => file.startsWith('vx/');

const RULES: Rule[] = [
  {
    id: 'R1 no template-built vx class names',
    description: 'class names must be literal so Tailwind can see them',
    patterns: [/vx-[\w-]*\$\{/, /\$\{[^}]*\}[\w-]*-vx-/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ['const c = `bg-vx-st-${k}-bg`;', 'const c = `${prefix}-vx-accent`;'],
    clean: ["const c = 'bg-vx-st-transit-bg';"],
  },
  {
    id: 'R2 no XSS sink (dangerouslySetInnerHTML / innerHTML)',
    description: 'vx renders text nodes only',
    patterns: [/dangerouslySetInnerHTML/, /\binnerHTML\b/],
    stripComments: false,
    appliesTo: everywhere,
    fires: ['<div dangerouslySetInnerHTML={{ __html: x }} />', 'el.innerHTML = x;'],
    clean: ['<div>{x}</div>'],
  },
  {
    id: 'R3 no opacity suffix on vx colours',
    description: 'vx colours are var() strings without alpha support',
    patterns: [/\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|placeholder)-vx-[\w-]+\/\d+/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["'bg-vx-accent/20'", "'text-vx-ink/60'"],
    clean: ["'bg-vx-accent'", "'w-1/2'"],
  },
  {
    id: 'R4 no dark: variants',
    description: 'themes switch through tokens',
    patterns: [/\bdark:/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["'dark:bg-x'", "'hover:dark:text-y'"],
    clean: ["'bg-vx-surface'"],
  },
  {
    id: 'R5 no legacy classes',
    description: 'no primary-/gray-/slate-/dark- scales, saas-, workspace-app, bg-black, bg-white',
    patterns: [/\b(?:bg|text|border|ring)-(?:primary|gray|slate|dark)-\d*/, /saas-/, /workspace-app/, /\bbg-black\b/, /\bbg-white\b/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["'bg-primary-600'", "'text-gray-500'", "'saas-card'", "'workspace-app'", "'bg-black'", "'bg-white'"],
    clean: ["'bg-vx-surface text-vx-ink'"],
  },
  {
    id: 'R6 only the four vx type sizes',
    description: 'no arbitrary text-[Npx] and no default tailwind text sizes',
    patterns: [/text-\[\d+(?:px|rem)\]/, /\btext-(?:xs|sm|base|lg|xl|2xl|3xl)\b/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["'text-[13px]'", "'text-sm'", "'text-2xl'"],
    clean: ["'text-vx-body text-vx-label'"],
  },
  {
    id: 'R7 only font weights 400 and 600',
    description: 'only font-normal and font-semibold',
    patterns: [/\bfont-(?:thin|extralight|light|medium|bold|extrabold|black)\b/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["'font-bold'", "'font-medium'"],
    clean: ["'font-semibold font-normal font-mono'"],
  },
  {
    id: 'R8 no network or enforcement path in vx',
    description: 'display-only components: no fetch, axios, api-client, react-query, router',
    patterns: [/\bfetch\s*\(/, /\baxios\b/, /\bXMLHttpRequest\b/, /@vectra\/api-client/, /@tanstack\/react-query/, /\buseRouter\b/, /next\/navigation/],
    stripComments: true,
    appliesTo: vxOnly,
    fires: ["fetch('/api')", "import axios from 'axios';", "import { apiFetch } from '@vectra/api-client';", "import { useQuery } from '@tanstack/react-query';", 'const r = useRouter();', "import { x } from 'next/navigation';", 'new XMLHttpRequest()'],
    clean: ["import { cn } from './cn';"],
  },
  {
    id: 'R9 no css imports from TS',
    description: 'tokens.css is loaded by the app, never imported by vx or i18n',
    patterns: [/(?:from\s*|import\s*|require\(\s*)['"][^'"]*\.css['"]/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["import './tokens.css';", "import s from './x.css';", "require('./x.css')"],
    clean: ["import { cn } from './cn';"],
  },
  {
    id: 'R10 no hard-coded locale',
    description: 'formatting follows the active locale, never en-US',
    patterns: [/toLocaleString\(\s*['"]en-US['"]/],
    stripComments: true,
    appliesTo: everywhere,
    fires: ["n.toLocaleString('en-US')", 'n.toLocaleString( "en-US" )'],
    clean: ['n.toLocaleString(locale)'],
  },
];

function violations(rule: Rule, sources: ScannedSource[]): string[] {
  const out: string[] = [];
  for (const { file, text } of sources) {
    if (!rule.appliesTo(file)) continue;
    const body = rule.stripComments ? stripComments(text) : text;
    for (const pattern of rule.patterns) {
      const match = pattern.exec(body);
      if (match) out.push(`${file}: ${match[0]} (${pattern})`);
    }
  }
  return out;
}

function matchesAny(rule: Rule, sample: string): boolean {
  const body = rule.stripComments ? stripComments(sample) : sample;
  return rule.patterns.some((pattern) => pattern.test(body));
}

const SOURCES = listVxSources();

for (const rule of RULES) {
  test(`${rule.id}: real sources comply`, () => {
    const found = violations(rule, SOURCES);
    assert.deepEqual(found, [], `${rule.description}\n${found.join('\n')}`);
  });

  test(`${rule.id}: synthetic violations fire, clean samples pass`, () => {
    for (const sample of rule.fires) assert.ok(matchesAny(rule, sample), `should fire: ${sample}`);
    for (const sample of rule.clean) assert.ok(!matchesAny(rule, sample), `should not fire: ${sample}`);
  });
}

test('comments are stripped but string literals are kept', () => {
  assert.ok(!matchesAny(RULES[2], "// the preset forbids bg-vx-accent/20\nconst a = 'bg-vx-accent';"));
  assert.ok(!matchesAny(RULES[2], '/* bg-vx-accent/20 */ const a = 1;'));
  assert.ok(matchesAny(RULES[2], "const a = 'bg-vx-accent/20'; // fine"));
  assert.ok(matchesAny(RULES[2], "const url = 'http://x'; const a = 'bg-vx-accent/20';"));
});

test('sanity: the scan includes the semaphore components and enough files', () => {
  const files = SOURCES.map((source) => source.file);
  assert.ok(files.includes('vx/VxRiskBadge.tsx'), 'VxRiskBadge.tsx missing from scan');
  assert.ok(files.includes('vx/VxMeter.tsx'), 'VxMeter.tsx missing from scan');
  assert.ok(files.some((file) => file.startsWith('i18n/')), 'i18n sources missing from scan');
  assert.ok(files.length >= 20, `only ${files.length} files scanned`);
});
