// Smoke test for plugins.api.ts's flattenInstallDetail() — run via
// `npx tsx`. No test framework dependency — mirrors the plain-Node
// assert-based smoke script pattern used elsewhere in this app
// (see ../miniProgram/plugins/manifest.test.ts).

import assert from 'node:assert';
import { flattenInstallDetail, type InstalledPlugin } from './plugins.api';

function rawInstallDetail() {
  return {
    install: {
      id: 'i1',
      tenant_id: 't1',
      plugin_id: 'p1',
      pinned_version: '1.0.0',
      pinned_version_id: 'v1',
      origin_at_install: 'ai' as const,
      confirmed_action_kinds: [],
      installed_by: 'u1',
      created_at: '2026-07-26T00:00:00.000Z',
      updated_at: '2026-07-26T00:00:00.000Z',
    },
    manifest: { id: 'p1' } as unknown as InstalledPlugin['manifest'],
    granted_action_kinds: [],
    update_available_version: null,
    pinned_version_status: 'published' as const,
    revoked_reason: null,
  };
}

// Test 1: flattenInstallDetail() unwraps the nested raw shape into the flat
// InstalledPlugin shape every consumer expects.
{
  const raw = rawInstallDetail();
  const result = flattenInstallDetail(raw);

  assert.deepStrictEqual(result, {
    install_id: 'i1',
    plugin_id: 'p1',
    pinned_version: '1.0.0',
    origin: 'ai',
    manifest: { id: 'p1' },
    granted_action_kinds: [],
    update_available_version: null,
    pinned_version_status: 'published',
    revoked_reason: null,
  }, 'Test 1 failed: flattenInstallDetail should map nested install fields to a flat shape');
}

// Test 2: the mapping is total — every InstalledPlugin field is populated
// from the raw shape's corresponding nested field, none left undefined.
{
  const raw = rawInstallDetail();
  const result = flattenInstallDetail(raw);

  const requiredFields: (keyof InstalledPlugin)[] = [
    'install_id',
    'plugin_id',
    'pinned_version',
    'origin',
    'manifest',
    'granted_action_kinds',
    'update_available_version',
    'pinned_version_status',
    'revoked_reason',
  ];

  for (const field of requiredFields) {
    assert.notStrictEqual(
      result[field],
      undefined,
      `Test 2 failed: InstalledPlugin field "${field}" should not be undefined`
    );
  }
}

console.log('plugins.api.test.ts: all 2 behaviors passed');
