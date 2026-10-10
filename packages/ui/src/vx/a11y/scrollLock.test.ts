import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireBodyScrollLock, createScrollLock } from './scrollLock';

test('the first acquire hides overflow and counts one lock', () => {
  const target = { style: { overflow: 'auto' } };
  const lock = createScrollLock(target);
  lock.acquire();
  assert.equal(target.style.overflow, 'hidden');
  assert.equal(lock.count(), 1);
});

test('a nested lock keeps overflow hidden until the last release', () => {
  const target = { style: { overflow: 'auto' } };
  const lock = createScrollLock(target);
  const releaseA = lock.acquire();
  const releaseB = lock.acquire();
  assert.equal(lock.count(), 2);
  releaseA();
  assert.equal(target.style.overflow, 'hidden');
  assert.equal(lock.count(), 1);
  releaseB();
  assert.equal(target.style.overflow, 'auto');
  assert.equal(lock.count(), 0);
});

test('releasing the last lock restores an originally empty overflow value', () => {
  const target = { style: { overflow: '' } };
  const lock = createScrollLock(target);
  const release = lock.acquire();
  assert.equal(target.style.overflow, 'hidden');
  release();
  assert.equal(target.style.overflow, '');
});

test('calling the same release handle twice only decrements once', () => {
  const target = { style: { overflow: 'auto' } };
  const lock = createScrollLock(target);
  const releaseA = lock.acquire();
  lock.acquire();
  releaseA();
  releaseA();
  assert.equal(lock.count(), 1);
  assert.equal(target.style.overflow, 'hidden');
});

test('the original overflow is captured again after a full release cycle', () => {
  const target = { style: { overflow: 'auto' } };
  const lock = createScrollLock(target);
  lock.acquire()();
  target.style.overflow = 'scroll';
  const release = lock.acquire();
  release();
  assert.equal(target.style.overflow, 'scroll');
});

test('acquireBodyScrollLock returns a no-op release when there is no document', () => {
  const release = acquireBodyScrollLock();
  assert.equal(typeof release, 'function');
  assert.doesNotThrow(() => release());
});
