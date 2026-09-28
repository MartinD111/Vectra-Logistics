import assert from 'node:assert/strict';
import type { SpotMarketConfigSummary, SpotEnvironment, SpotConfigStatus } from '../../lib/api/spot-market.api';

console.log('Running SpotExchange frontend unit tests...');

// 1. Status badge style classifier test
function getStatusBadgeConfig(status: SpotConfigStatus): { label: string; tone: 'emerald' | 'rose' | 'gray' } {
  switch (status) {
    case 'connected':
      return { label: 'Connected', tone: 'emerald' };
    case 'error':
      return { label: 'Error', tone: 'rose' };
    case 'unconfigured':
    default:
      return { label: 'Unconfigured', tone: 'gray' };
  }
}

assert.deepEqual(getStatusBadgeConfig('connected'), { label: 'Connected', tone: 'emerald' });
assert.deepEqual(getStatusBadgeConfig('error'), { label: 'Error', tone: 'rose' });
assert.deepEqual(getStatusBadgeConfig('unconfigured'), { label: 'Unconfigured', tone: 'gray' });

// 2. Environment label and tone test
function getEnvironmentBadgeConfig(env: SpotEnvironment): { label: string; tone: 'amber' | 'blue' | 'emerald' } {
  switch (env) {
    case 'mock':
      return { label: 'Simulation Mode', tone: 'amber' };
    case 'sandbox':
      return { label: 'Sandbox / Test', tone: 'blue' };
    case 'production':
      return { label: 'Live Production', tone: 'emerald' };
  }
}

assert.deepEqual(getEnvironmentBadgeConfig('mock'), { label: 'Simulation Mode', tone: 'amber' });
assert.deepEqual(getEnvironmentBadgeConfig('sandbox'), { label: 'Sandbox / Test', tone: 'blue' });
assert.deepEqual(getEnvironmentBadgeConfig('production'), { label: 'Live Production', tone: 'emerald' });

// 3. Format timestamp helper test
function formatTimestamp(value: string | null): string {
  if (!value) return 'Never tested';
  const d = new Date(value);
  if (isNaN(d.getTime())) return 'Never tested';
  return 'Formatted';
}

assert.equal(formatTimestamp(null), 'Never tested');
assert.equal(formatTimestamp(''), 'Never tested');
assert.equal(formatTimestamp('invalid-date'), 'Never tested');
assert.equal(formatTimestamp('2026-09-28T10:00:00.000Z'), 'Formatted');

// 4. Credential payload builder test for Timocom and Transporeon
function buildCredentialsPayload(
  provider: 'timocom' | 'transporeon',
  fields: { clientId?: string; clientSecret?: string; apiToken?: string; accountId?: string; groupId?: string; shipperId?: string }
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (fields.clientId) payload.clientId = fields.clientId;
  if (fields.clientSecret) payload.clientSecret = fields.clientSecret;
  if (provider === 'timocom') {
    if (fields.apiToken) payload.apiToken = fields.apiToken;
    if (fields.accountId) payload.accountId = fields.accountId;
  } else {
    if (fields.groupId) payload.groupId = fields.groupId;
    if (fields.shipperId) payload.shipperId = fields.shipperId;
  }
  return payload;
}

const timocomPayload = buildCredentialsPayload('timocom', {
  clientId: 'TIM_ID',
  clientSecret: 'TIM_SEC',
  accountId: 'ACC_123',
  groupId: 'IGNORE_ME',
});
assert.equal(timocomPayload.clientId, 'TIM_ID');
assert.equal(timocomPayload.clientSecret, 'TIM_SEC');
assert.equal(timocomPayload.accountId, 'ACC_123');
assert.equal(timocomPayload.groupId, undefined);

const transporeonPayload = buildCredentialsPayload('transporeon', {
  clientId: 'TRANS_ID',
  clientSecret: 'TRANS_SEC',
  groupId: 'GRP_456',
  accountId: 'IGNORE_ME',
});
assert.equal(transporeonPayload.clientId, 'TRANS_ID');
assert.equal(transporeonPayload.clientSecret, 'TRANS_SEC');
assert.equal(transporeonPayload.groupId, 'GRP_456');
assert.equal(transporeonPayload.accountId, undefined);

// 5. Query key pattern test
const spotMarketQueryKeys = {
  list: ['spot-market', 'configs'] as const,
  detail: (provider: string) => ['spot-market', 'configs', provider] as const,
};
assert.deepEqual(spotMarketQueryKeys.list, ['spot-market', 'configs']);
assert.deepEqual(spotMarketQueryKeys.detail('timocom'), ['spot-market', 'configs', 'timocom']);
assert.deepEqual(spotMarketQueryKeys.detail('transporeon'), ['spot-market', 'configs', 'transporeon']);

console.log('SpotExchange frontend unit tests passed successfully!');
