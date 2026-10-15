import { afterEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { invoicingService } from '../billing/invoicing.service';
import { recordsRepository } from '../records/records.repository';
import { fleetRepository } from './fleet.repository';
import { fleetService } from './fleet.service';
import type { DispatchTodayRow, DispatchTowerRelations } from './fleet.types';

afterEach(() => mock.restoreAll());

const createdAt = new Date('2026-10-15T06:00:00.000Z');

function row(
  loadId: string,
  props: Record<string, unknown>,
  hasActiveException = false,
): DispatchTodayRow {
  return {
    load_id: loadId,
    load_props: props,
    load_created_at: createdAt,
    has_active_exception: hasActiveException,
    shipment_props: null,
  };
}

function relations(): DispatchTowerRelations {
  return { stops: [], activities: [], exceptions: [], telemetry: [], ltl_suggestions: [] };
}

describe('Dispatch Tower', () => {
  test('forwards authenticated tenant scope to every Tower repository read', async () => {
    const calls: Array<{ companyId: string; loadIds?: string[] }> = [];
    mock.method(fleetRepository, 'findDispatchTodayRows', async (companyId: string) => {
      calls.push({ companyId });
      return [row('load-a', { status: 'draft', client: 'allowed', agreed_rate: 1 })];
    });
    mock.method(fleetRepository, 'findDispatchTowerRelations', async (companyId: string, loadIds: string[]) => {
      calls.push({ companyId, loadIds });
      return relations();
    });
    mock.method(invoicingService, 'assertCreditOk', async () => ({} as Awaited<ReturnType<typeof invoicingService.assertCreditOk>>));

    await fleetService.getDispatchTower('tenant-a');

    assert.deepEqual(calls, [
      { companyId: 'tenant-a' },
      { companyId: 'tenant-a', loadIds: ['load-a'] },
    ]);
  });

  test('uses the existing credit guard read projection for every documented block and never writes', async () => {
    const writes = mock.method(recordsRepository, 'updateRecord', async () => {
      throw new Error('Tower read projection must not write');
    });
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('limit', { status: 'draft', client: 'limit', agreed_rate: 1 }),
      row('overdue', { status: 'assigned', client: 'overdue', agreed_rate: 1 }),
      row('unavailable', { status: 'in_transit', client: 'unavailable', agreed_rate: 1 }),
    ]);
    mock.method(fleetRepository, 'findDispatchTowerRelations', async () => relations());
    mock.method(invoicingService, 'assertCreditOk', async (clientId: string) => {
      const reason = clientId === 'limit' ? 'credit_limit_exceeded'
        : clientId === 'overdue' ? 'credit_overdue' : 'credit_data_unavailable';
      throw new AppError(403, 'Authoritative credit block', reason);
    });

    const tower = await fleetService.getDispatchTower('tenant-a');

    assert.deepEqual(tower.loads.map((load) => load.credit), [
      { blocked: true, reason: 'credit_limit_exceeded' },
      { blocked: true, reason: 'credit_overdue' },
      { blocked: true, reason: 'credit_data_unavailable' },
    ]);
    assert.equal(writes.mock.calls.length, 0);
    assert.equal('override' in tower.loads[0], false);
  });

  test('does not flatten unexpected credit-guard failures into a safe Tower row', async () => {
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('load-a', { status: 'draft', client: 'client-a', agreed_rate: 1 }),
    ]);
    mock.method(invoicingService, 'assertCreditOk', async () => {
      throw new AppError(500, 'Billing unavailable');
    });

    await assert.rejects(fleetService.getDispatchTower('tenant-a'), { status: 500 });
  });

  test('associates only returned tenant data, keeps exception status, LTL context, and location truthfulness explicit', async () => {
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('load-a', { status: 'assigned', client: 'allowed', agreed_rate: 1, latitude: 'bad', longitude: 14.5 }, true),
      row('load-b', { status: 'draft', client: 'allowed', agreed_rate: 1 }),
    ]);
    mock.method(fleetRepository, 'findDispatchTowerRelations', async () => ({
      stops: [{ load_id: 'load-a', id: 'stop-a', props: { name: 'Ljubljana', sequence_index: 1, status: 'pending' } }],
      activities: [{ load_id: 'load-a', occurred_at: createdAt, verb: 'dispatch.load.assigned' }],
      exceptions: [{ load_id: 'load-a', id: 'exception-a', severity: 'critical', title: 'Border delay', created_at: createdAt }],
      telemetry: [{ load_id: 'load-b', lat: 46.05, lng: 14.5, observed_at: new Date(Date.now() - 31 * 60 * 1000) }],
      ltl_suggestions: [{
        load_id: 'load-a', id: 'ltl-a', route_label: 'LJ → AT', detour_km: 12, detour_min: 16,
        spare_after_kg: 1000, spare_after_pallets: 2, spare_after_volume_m3: 4,
      }],
    }));
    mock.method(invoicingService, 'assertCreditOk', async () => ({} as Awaited<ReturnType<typeof invoicingService.assertCreditOk>>));

    const tower = await fleetService.getDispatchTower('tenant-a');

    assert.equal(tower.loads.length, 2);
    assert.equal(tower.loads[0].id, 'load-a');
    assert.equal(tower.loads[0].status, 'exception');
    assert.deepEqual(tower.loads[0].location, {
      coordinates: null, freshness: 'unavailable', observed_at: null,
    });
    assert.deepEqual(tower.loads[0].detail.stops.map((stop) => stop.id), ['stop-a']);
    assert.deepEqual(tower.loads[0].detail.exception?.id, 'exception-a');
    assert.deepEqual(tower.loads[0].detail.ltl_suggestions.map((suggestion) => suggestion.id), ['ltl-a']);
    assert.equal(tower.loads[1].location.freshness, 'stale');
  });

  test('accepts only the agreed filters and applies them after the authoritative credit projection', async () => {
    mock.method(fleetRepository, 'findDispatchTodayRows', async () => [
      row('blocked', { status: 'assigned', client: 'limit', agreed_rate: 1, load_number: 'LD-42' }),
      row('open', { status: 'draft', client: 'allowed', agreed_rate: 1, load_number: 'LD-43' }),
    ]);
    mock.method(fleetRepository, 'findDispatchTowerRelations', async () => relations());
    mock.method(invoicingService, 'assertCreditOk', async (clientId: string) => {
      if (clientId === 'limit') throw new AppError(403, 'Blocked', 'credit_limit_exceeded');
      return {} as Awaited<ReturnType<typeof invoicingService.assertCreditOk>>;
    });

    const tower = await fleetService.getDispatchTower('tenant-a', { credit_blocked: 'true', search: 'ld-42' });
    assert.deepEqual(tower.loads.map((load) => load.id), ['blocked']);
    await assert.rejects(fleetService.getDispatchTower('tenant-a', { company_id: 'tenant-b' }), { status: 400 });
  });

  test('keeps every aggregate SQL read tenant-first and never looks up a load by id alone', async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    mock.method(db, 'query', async <T>(sql: string, values?: unknown[]) => {
      calls.push({ sql, values: values ?? [] });
      return { rows: [] as T[] };
    });

    await fleetRepository.findDispatchTowerRelations('tenant-a', ['load-a']);

    assert.equal(calls.length, 5);
    for (const call of calls) {
      assert.equal(call.values[0], 'tenant-a');
      assert.match(call.sql, /company_id = \$1|tenant_id = \$1/);
      assert.match(call.sql, /\$2/);
    }
  });
});
