import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthError } from '../../../../../packages/auth/src/AuthContext';
import { mapAuthError } from './authErrors';

test('AuthError carries status and keeps message', () => {
  const e = new AuthError('Invalid credentials', 401);
  assert.ok(e instanceof Error);
  assert.equal(e.name, 'AuthError');
  assert.equal(e.status, 401);
  assert.equal(e.message, 'Invalid credentials');
});

test('login mapping', () => {
  assert.deepEqual(mapAuthError(new AuthError('Invalid credentials', 401), 'login'), { kind: 'key', key: 'auth.error.invalidCredentials' });
  assert.deepEqual(mapAuthError(new Error('Invalid credentials'), 'login'), { kind: 'key', key: 'auth.error.invalidCredentials' });
  assert.deepEqual(mapAuthError(new AuthError('boom', 500), 'login'), { kind: 'key', key: 'auth.error.generic' });
  assert.deepEqual(mapAuthError(new AuthError('Some server text', 400), 'login'), { kind: 'key', key: 'auth.error.generic' });
});

test('network failures map to network copy in every mode', () => {
  for (const mode of ['login', 'signup', 'forgot'] as const) {
    assert.deepEqual(mapAuthError(new TypeError('Failed to fetch'), mode), { kind: 'key', key: 'auth.error.network' });
  }
});

test('signup keeps API 4xx text, hides 5xx', () => {
  assert.deepEqual(mapAuthError(new AuthError('Email already registered', 409), 'signup'), { kind: 'verbatim', message: 'Email already registered' });
  assert.deepEqual(mapAuthError(new AuthError('db down', 500), 'signup'), { kind: 'key', key: 'auth.error.generic' });
});

test('forgot maps non-network to generic', () => {
  assert.deepEqual(mapAuthError(new Error('x'), 'forgot'), { kind: 'key', key: 'auth.error.generic' });
  assert.deepEqual(mapAuthError('weird', 'forgot'), { kind: 'key', key: 'auth.error.generic' });
});
