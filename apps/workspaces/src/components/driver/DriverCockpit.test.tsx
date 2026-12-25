import assert from 'node:assert/strict';
import { test } from 'node:test';
import { primaryActionForStop, stopStageMeta, stopTypeLabel } from './DriverCockpit';
import type { DriverStopView } from '../../lib/api/driver.api';

function makeStop(patch: Partial<DriverStopView>): DriverStopView {
  return {
    id: 'stop-1',
    load_id: 'load-1',
    sequence_index: 1,
    stop_type: 'delivery',
    location_name: 'BTC Ljubljana',
    address: 'Letališka 29',
    eta: '2026-12-25T13:00:00.000Z',
    stage: 'pending',
    raw_status: 'pending',
    contact_name: 'Petra',
    contact_phone: '+38615851100',
    instructions: null,
    driver_note: null,
    failure_reason: null,
    recipient_name: null,
    pod_url: null,
    pod_uploaded_at: null,
    signature_captured: false,
    updated_at: null,
    is_virtual: false,
    ...patch,
  };
}

test('primaryActionForStop progresses deterministically across pickup, delivery, failed, and done stops', () => {
  assert.deepEqual(primaryActionForStop(makeStop({ stage: 'pending', stop_type: 'pickup' })), {
    kind: 'action',
    action: 'arrived',
    label: 'Potrdi prihod',
  });
  assert.deepEqual(primaryActionForStop(makeStop({ stage: 'arrived', stop_type: 'pickup' })), {
    kind: 'action',
    action: 'picked_up',
    label: 'Potrdi prevzem tovora',
  });
  assert.deepEqual(primaryActionForStop(makeStop({ stage: 'arrived', stop_type: 'delivery' })), {
    kind: 'pod',
    label: 'Zajemi POD in zaključi dostavo',
  });
  assert.deepEqual(primaryActionForStop(makeStop({ stage: 'failed', stop_type: 'delivery' })), {
    kind: 'action',
    action: 'arrived',
    label: 'Poskusi znova — potrdi prihod',
  });
  assert.equal(primaryActionForStop(makeStop({ stage: 'delivered' })).kind, 'done');
  assert.equal(primaryActionForStop(makeStop({ stage: 'picked_up' })).kind, 'done');
});

test('Slovenian labels cover every stop type and stage cleanly', () => {
  assert.equal(stopTypeLabel('pickup'), 'Prevzem');
  assert.equal(stopTypeLabel('delivery'), 'Dostava');
  assert.equal(stopTypeLabel('relay'), 'Preklad');
  assert.equal(stopStageMeta('pending').tone, 'pending');
  assert.equal(stopStageMeta('arrived').tone, 'arrived');
  assert.equal(stopStageMeta('delivered').tone, 'done');
  assert.equal(stopStageMeta('failed').tone, 'failed');
});
