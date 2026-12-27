import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '../../../../../packages/ui/src/i18n/en';
import { findDictionaryKeyLiterals, findHardcodedEnglish, readAppSource } from '../../../../../packages/ui/src/vx/sourceScan';

const page = readAppSource('app/auth/page.tsx');

test('auth page exists', () => {
  assert.ok(page);
});

test('no hard-coded English and every dictionary key exists', () => {
  assert.ok(page);
  assert.deepEqual(findHardcodedEnglish(page.text, page.file), []);
  const dictionary = en as Record<string, string>;
  const keys = findDictionaryKeyLiterals(page.text, page.file);
  assert.ok(keys.length > 10);
  assert.deepEqual(keys.filter((key) => !(key in dictionary)), []);
});

test('legacy behaviour is preserved', () => {
  assert.ok(page);
  for (const needle of ['first_name', 'last_name', 'company_vat', 'company_address', 'company_city', 'company_country', '/api/auth/forgot-password', 'login-email', 'signup-email', 'forgot-email']) {
    assert.ok(page.text.includes(needle), needle);
  }
});

test('Launch is the default destination and next/image is gone', () => {
  assert.ok(page);
  assert.ok(!page.text.includes("'/dashboard'"));
  assert.ok(!page.text.includes('next/image'));
  assert.ok(page.text.includes('resolvePostLogin'));
});

test('verifyToken and resetToken flows are wired with minLength={8}', () => {
  assert.ok(page);
  for (const needle of [
    'verifyToken',
    'resetToken',
    '/api/auth/verify-email',
    '/api/auth/reset-password',
    'reset-password',
    'reset-confirm-password',
    'minLength={8}',
  ]) {
    assert.ok(page.text.includes(needle), needle);
  }
});
