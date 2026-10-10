import assert from 'node:assert/strict';
import test from 'node:test';
import { meterPercent, riskTier } from './riskTier';

test('below 70 percent of the limit is green', () => {
  assert.equal(riskTier(50, 100), 'g');
});

test('exactly 70 percent of the limit is amber', () => {
  assert.equal(riskTier(70, 100), 'a');
});

test('just under the limit is still amber', () => {
  assert.equal(riskTier(99, 100), 'a');
});

test('reaching or exceeding the limit is red', () => {
  assert.equal(riskTier(100, 100), 'r');
  assert.equal(riskTier(150, 100), 'r');
});

test('a zero or negative max is treated as fully used and is red', () => {
  assert.equal(riskTier(0, 0), 'r');
  assert.equal(riskTier(10, -5), 'r');
});

test('custom thresholds shift the amber and red boundaries', () => {
  const t = { amber: 0.5, red: 0.9 };
  assert.equal(riskTier(49, 100, t), 'g');
  assert.equal(riskTier(50, 100, t), 'a');
  assert.equal(riskTier(90, 100, t), 'r');
});

test('meterPercent clamps to the 0..100 range', () => {
  assert.equal(meterPercent(150, 100), 100);
  assert.equal(meterPercent(-5, 100), 0);
});

test('meterPercent returns the exact ratio inside the range', () => {
  assert.equal(meterPercent(25, 200), 12.5);
});

test('meterPercent treats a non-positive max as 100 percent', () => {
  assert.equal(meterPercent(0, 0), 100);
  assert.equal(meterPercent(5, -1), 100);
});
