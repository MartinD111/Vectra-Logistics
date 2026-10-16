import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceListItem } from '@/lib/api/tenantWorkspace.api';
import { resolveWorkspaceState } from './workspaceState';

const w: WorkspaceListItem = {
  id: '1', slug: 'acme', name: 'Acme', kind: 'dispatcher', enabled_modules: [], logo_url: null,
  primary_color: null, accent_color: null, header_title: null, locale: 'en', currency: 'EUR', created_at: '2026-01-01',
};
const idle = { isLoading: false, isError: false };

test('loading and error', () => {
  assert.equal(resolveWorkspaceState(undefined, { isLoading: true, isError: false }, 'acme').state, 'loading');
  assert.equal(resolveWorkspaceState(undefined, { isLoading: false, isError: true }, 'acme').state, 'error');
});

test('ready with matching slug, notFound otherwise (no leak)', () => {
  assert.deepEqual(resolveWorkspaceState([w], idle, 'acme'), { state: 'ready', workspace: w });
  assert.deepEqual(resolveWorkspaceState([w], idle, 'other-tenant'), { state: 'notFound', workspace: null });
});

test('null slug with a loaded list is ready with no workspace', () => {
  assert.deepEqual(resolveWorkspaceState([w], idle, null), { state: 'ready', workspace: null });
});
