import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { fleetRepository } from './fleet.repository';
import { buildDispatchToday, fleetService } from './fleet.service';
import { invoicingService } from '../billing/invoicing.service';
import { recordsRepository } from '../records/records.repository';
import { AppError } from '../../core/errors/AppError';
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

  test('projects the existing credit guard outcomes without writes or local balance decisions', async () => {
    const writes = mock.method(recordsRepository, 'updateRecord', async () => {
      throw new Error('Today credit projection must not write records');
    });
    const guard = mock.method(invoicingService, 'assertCreditOk', async (clientId: string) => {
      if (clientId === 'overdue') {
        throw new AppError(403, 'Assignment blocked because the client has overdue invoices.', 'credit_overdue');
      }
      if (clientId === 'unavailable') {
        throw new AppError(403, 'Assignment blocked because client credit data could not be verified.', 'credit_data_unavailable');
      }
      if (clientId === 'limit') {
        throw new AppError(403, 'Assignment blocked because the client credit limit would be exceeded.', 'credit_limit_exceeded');
      }
      return {} as Awaited<ReturnType<typeof invoicingService.assertCreditOk>>;
    });
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('overdue-load', { status: 'draft', client: 'overdue', agreed_rate: 10 }),
      row('unavailable-load', { status: 'assigned', client: 'unavailable', agreed_rate: 20 }),
      row('limit-load', { status: 'in_transit', client: 'limit', agreed_rate: 30 }),
      row('allowed-load', { status: 'draft', client: 'allowed', agreed_rate: 40 }),
      row('missing-client', { status: 'draft', agreed_rate: 50 }),
      row('closed-load', { status: 'completed', client: 'allowed', agreed_rate: 60 }),
    ]);

    const today = await fleetService.getDispatchToday('tenant-credit');

    assert.deepEqual(today.summary, { open: 3, assigned: 1, transit: 1, exception: 0, total: 5 });
    assert.deepEqual(today.loads.map((load) => [load.id, load.credit]), [
      ['overdue-load', { blocked: true, reason: 'credit_overdue' }],
      ['unavailable-load', { blocked: true, reason: 'credit_data_unavailable' }],
      ['limit-load', { blocked: true, reason: 'credit_limit_exceeded' }],
      ['allowed-load', { blocked: false, reason: null }],
      ['missing-client', { blocked: true, reason: 'credit_data_unavailable' }],
    ]);
    assert.deepEqual(guard.mock.calls.map((call) => call.arguments.slice(0, 3)), [
      ['overdue', 'tenant-credit', 10],
      ['unavailable', 'tenant-credit', 20],
      ['limit', 'tenant-credit', 30],
      ['allowed', 'tenant-credit', 40],
    ]);
    assert.equal(writes.mock.calls.length, 0);
  });

  test('rethrows unexpected credit-policy failures instead of reporting a safe queue row', async () => {
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('load-1', { status: 'draft', client: 'client-1', agreed_rate: 10 }),
    ]);
    mock.method(invoicingService, 'assertCreditOk', async () => {
      throw new AppError(500, 'Billing service failed');
    });

    await assert.rejects(fleetService.getDispatchToday('tenant-credit'), { status: 500 });
  });

  test('builds a read-only tower projection with explicit missing locations', async () => {
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('located', { status: 'assigned', client: 'client-1', agreed_rate: 1, lat: 46.05, lng: 14.5 }),
      row('unlocated', { status: 'draft', client: 'client-1', agreed_rate: 1 }),
    ]);
    mock.method(fleetRepository, 'findDispatchTowerRelations', async () => ({
      stops: [], activities: [], exceptions: [], telemetry: [], ltl_suggestions: [],
    }));
    mock.method(invoicingService, 'assertCreditOk', async () => ({} as Awaited<ReturnType<typeof invoicingService.assertCreditOk>>));
    const tower = await fleetService.getDispatchTower('tenant-a');
    assert.deepEqual(tower.loads.map((load) => load.location), [
      { coordinates: { lat: 46.05, lng: 14.5 }, freshness: 'available', observed_at: null },
      { coordinates: null, freshness: 'unavailable', observed_at: null },
    ]);
    assert.equal(tower.loads[0].credit.blocked, false);
  });
});
