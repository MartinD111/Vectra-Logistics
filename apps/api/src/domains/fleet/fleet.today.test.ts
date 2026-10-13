import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { fleetRepository } from './fleet.repository';
import { buildDispatchToday, fleetService } from './fleet.service';
import type { DispatchTodayRow } from './fleet.types';

afterEach(() => mock.restoreAll());

const createdAt = new Date('2026-10-13T08:00:00.000Z');

function row(
  loadId: string,
  props: Record<string, unknown>,
  shipmentProps: Record<string, unknown> | null = null,
  hasActiveException = false,
): DispatchTodayRow {
  return {
    load_id: loadId,
    load_props: props,
    load_created_at: createdAt,
    has_active_exception: hasActiveException,
    shipment_props: shipmentProps,
  };
}

describe('Dispatch Today', () => {
  test('maps canonical lifecycle states, promotes active exceptions, and excludes closed loads', () => {
    const today = buildDispatchToday([
      row('draft', { status: 'draft' }),
      row('assigned', { status: 'assigned' }),
      row('dispatched', { status: 'dispatched' }),
      row('transit', { status: 'in_transit' }),
      row('exception', { status: 'in_transit' }, null, true),
      row('flagged', { status: 'assigned', exception_flag: true }),
      row('delivered', { status: 'delivered' }),
      row('completed', { status: 'completed' }),
      row('cancelled', { status: 'cancelled' }),
    ]);

    assert.deepEqual(today.summary, { open: 1, assigned: 1, transit: 2, exception: 2, total: 6 });
    assert.deepEqual(today.loads.map((load) => [load.id, load.status]), [
      ['draft', 'open'], ['assigned', 'assigned'], ['dispatched', 'transit'],
      ['transit', 'transit'], ['exception', 'exception'], ['flagged', 'exception'],
    ]);
  });

  test('aggregates capacity only from linked shipment values, including volume fallback', () => {
    const today = buildDispatchToday([
      row('load-1', { load_number: 'LD-1', status: 'assigned' }, { weight: 1_200, pallets: 4, volume_m3: 9.5 }),
      row('load-1', { load_number: 'LD-1', status: 'assigned' }, { weight_kg: 800, pallets: 2 }),
      row('load-2', { status: 'draft', max_weight_kg: 24_000 }),
    ]);

    assert.deepEqual(today.loads[0].capacity, { weight_kg: 2_000, pallets: 6, volume_m3: 14.3 });
    assert.deepEqual(today.loads[1].capacity, { weight_kg: 0, pallets: 0, volume_m3: 0 });
  });

  test('queries Today rows with the authenticated company as the only parameter', async () => {
    let sql = '';
    let params: unknown[] = [];
    mock.method(db, 'query', async <T>(query: string, values?: unknown[]) => {
      sql = query;
      params = values ?? [];
      return { rows: [] as T[] };
    });

    await fleetRepository.findDispatchTodayRows('tenant-a');

    assert.deepEqual(params, ['tenant-a']);
    assert.match(sql, /lc\.company_id = \$1/);
    assert.match(sql, /l\.company_id = \$1/);
    assert.match(sql, /s\.company_id = \$1/);
    assert.match(sql, /e\.company_id = \$1/);
  });

  test('service forwards its tenant scope to the repository', async () => {
    let companyId = '';
    mock.method(fleetRepository, 'findDispatchTodayRows', async (id: string) => {
      companyId = id;
      return [row('load-1', { status: 'draft' })];
    });

    const today = await fleetService.getDispatchToday('tenant-b');

    assert.equal(companyId, 'tenant-b');
    assert.equal(today.summary.open, 1);
  });
});
