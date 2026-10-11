// Source scanning helpers for the permanent vx guards (dictionary keys, hard-coded English).
// Parsing only: nothing from the scanned files is executed. Not exported from the vx barrel.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';

export interface ScannedSource {
  file: string;
  text: string;
}

export interface EnglishFinding {
  line: number;
  text: string;
}

/** Explicit exceptions to the no-hard-coded-English rule. Intentionally empty: move strings into the dictionary instead. */
export const ALLOWED_ENGLISH: ReadonlyArray<{ file: string; text: string; reason: string }> = [];

const VX_DIR = __dirname;
const I18N_DIR = path.resolve(__dirname, '..', 'i18n');

function isScannable(name: string): boolean {
  if (!(name.endsWith('.ts') || name.endsWith('.tsx'))) return false;
  if (name.endsWith('.test.ts') || name.endsWith('.test.tsx') || name.endsWith('.generated.ts')) return false;
  return name !== 'sourceScan.ts';
}

function collect(directory: string, recursive: boolean): string[] {
  return readdirSync(directory).flatMap((name) => {
    const target = path.join(directory, name);
    if (statSync(target).isDirectory()) return recursive ? collect(target, true) : [];
    return isScannable(name) ? [target] : [];
  });
}

/** Non-test sources of vx (top level plus a11y) and i18n (recursive). */
export function listVxSources(): ScannedSource[] {
  const files = [
    ...collect(VX_DIR, false),
    ...collect(path.join(VX_DIR, 'a11y'), false),
    ...collect(I18N_DIR, true),
  ];
  return files.sort().map((file) => ({ file: path.relative(path.resolve(__dirname, '..'), file).split(path.sep).join('/'), text: readFileSync(file, 'utf8') }));
}

const APP_SRC_DIR = path.resolve(__dirname, '..', '..', '..', '..', 'apps', 'workspaces', 'src');
const APP_SHELL_DIRS = ['components/shell', 'components/launch', 'components/auth'];

function toApp(file: string): ScannedSource {
  return {
    file: `apps/workspaces/src/${path.relative(APP_SRC_DIR, file).split(path.sep).join('/')}`,
    text: readFileSync(file, 'utf8'),
  };
}

/** Non-test sources under apps/workspaces components/{shell,launch,auth}; missing directories are skipped. */
export function listAppShellSources(): ScannedSource[] {
  return APP_SHELL_DIRS.flatMap((dir) => {
    const target = path.join(APP_SRC_DIR, dir);
    return existsSync(target) ? collect(target, true) : [];
  })
    .sort()
    .map(toApp);
}

/** One file relative to apps/workspaces/src, or null when it does not exist. */
export function readAppSource(relativePath: string): ScannedSource | null {
  const target = path.join(APP_SRC_DIR, relativePath);
  return existsSync(target) && statSync(target).isFile() ? toApp(target) : null;
}

function parse(text: string, fileName: string): ts.SourceFile {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.ES2022, true, kind);
}

function visit(node: ts.Node, callback: (node: ts.Node) => void): void {
  callback(node);
  ts.forEachChild(node, (child) => visit(child, callback));
}

const KEY_PATTERN = /^(common|status|risk|a11y|shell|auth|launch)\.[A-Za-z0-9_.]+$/;

function isStringLike(node: ts.Node): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

/** Dictionary keys referenced by a file: first argument of t()/tn(), or any literal shaped like a key. */
export function findDictionaryKeyLiterals(text: string, fileName: string): string[] {
  const source = parse(text, fileName);
  const found = new Set<string>();
  visit(source, (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === 't' || node.expression.text === 'tn')) {
      const first = node.arguments[0];
      if (first && isStringLike(first)) found.add(first.text);
    }
    if (isStringLike(node) && KEY_PATTERN.test(node.text)) found.add(node.text);
  });
  return [...found];
}

const ENGLISH_ATTRIBUTES = ['aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'title', 'placeholder', 'alt', 'label'];
const HAS_WORD = /[A-Za-z]{2,}/;

/** User-visible English outside the dictionary: JSX text, selected JSX attributes, string-literal JSX expressions. */
export function findHardcodedEnglish(text: string, fileName: string): EnglishFinding[] {
  const source = parse(text, fileName);
  const findings: EnglishFinding[] = [];
  const add = (node: ts.Node, value: string): void => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    findings.push({ line: line + 1, text: value.trim() });
  };
  visit(source, (node) => {
    if (ts.isJsxText(node)) {
      if (HAS_WORD.test(node.text.trim())) add(node, node.text);
      return;
    }
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(source);
      if (!ENGLISH_ATTRIBUTES.includes(name) || !node.initializer) return;
      const init = node.initializer;
      if (isStringLike(init) && HAS_WORD.test(init.text)) add(node, init.text);
      else if (ts.isJsxExpression(init) && init.expression && isStringLike(init.expression) && HAS_WORD.test(init.expression.text)) add(node, init.expression.text);
      return;
    }
    if (ts.isJsxExpression(node) && node.expression && isStringLike(node.expression) && HAS_WORD.test(node.expression.text)) {
      // Attribute initialisers are handled above; only child expressions are reported here.
      if (!ts.isJsxAttribute(node.parent)) add(node, node.expression.text);
    }
  });
  return findings.filter((finding) => !ALLOWED_ENGLISH.some((allowed) => allowed.file === fileName && allowed.text === finding.text));
}
