import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { resolveLocale } from '@vectra/ui';

const source = readFileSync(path.join(__dirname, 'SettingsWorkspace.tsx'), 'utf8');

test('SettingsWorkspace uses Next Link for integrations instead of full-page anchor reload', () => {
  assert.match(source, /import Link from 'next\/link';/);
  assert.match(source, /<Link href=\{`\/w\/\$\{workspace\.slug\}\/integrations`\}/);
  assert.doesNotMatch(source, /<a href=\{`\/w\/\$\{workspace\.slug\}\/integrations`\}/);
});

test('SettingsWorkspace surfaces both invite success and invite error feedback', () => {
  assert.match(source, /inviteSentTo/);
  assert.match(source, /role="status"[^>]*>[\s\S]*Invitation sent to \{inviteSentTo\}\./);
  assert.match(source, /\{invite\.isError &&[\s\S]*role="alert"/);
});

test('SettingsWorkspace preserves WAI-ARIA tablist roving navigation and heading hierarchy', () => {
  assert.match(source, /role="tablist"/);
  assert.match(source, /role="tab"/);
  assert.match(source, /tabIndex=\{tab === item\.id \? 0 : -1\}/);
  assert.match(source, /onKeyDown=\{\(e\) => onTabKeyDown\(e, idx\)\}/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /ArrowLeft/);
  assert.match(source, /role="tabpanel"/);
  assert.match(source, /<h1[\s>]/);
  assert.match(source, /<h2[\s>]/);
  assert.match(source, /<h3[\s>]/);
});

test('SettingsWorkspace language selector supports en, sl, and documents de fallback', () => {
  assert.match(source, /<option value="en">English<\/option>/);
  assert.match(source, /<option value="sl">Slovenian \(Slovenščina\)<\/option>/);
  assert.match(source, /<option value="de">German \(falls back to English\)<\/option>/);
  assert.equal(resolveLocale('sl'), 'sl');
  assert.equal(resolveLocale('de'), 'en');
});

test('SettingsWorkspace honors valid ?tab= deep links and links back to team workspace', () => {
  assert.match(source, /VALID_TABS:\s*readonly Tab\[\]\s*=\s*\['general',\s*'modules',\s*'team',\s*'integrations',\s*'ai'\]/);
  assert.match(source, /VALID_TABS\.includes\(param as Tab\)/);
  assert.match(source, /buildWsHref\(workspace\.slug,\s*'\/team'\)/);
});
