import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableStarterId } from './templates';

test('allows known starter templates, including blank programs', () => {
  assert.equal(availableStarterId('extractor'), 'extractor');
  assert.equal(availableStarterId('blank'), 'blank');
});

test('rejects coming-soon and unknown starter IDs', () => {
  assert.equal(availableStarterId('carrier-edi'), null);
  assert.equal(availableStarterId('not-a-template'), null);
  assert.equal(availableStarterId(null), null);
});
