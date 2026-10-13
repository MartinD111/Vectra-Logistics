import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { db } from '../../core/db';
import { marketplaceRepository } from './marketplace.repository';

test('findActiveShipments filters by valid active shipment_status labels', async () => {
  const queryMock = mock.method(db, 'query', async () => ({ rows: [] }));

  try {
    const shipments = await marketplaceRepository.findActiveShipments();

    assert.deepEqual(shipments, []);
    assert.equal(queryMock.mock.callCount(), 1);
    const sql = queryMock.mock.calls[0].arguments[0] as string;
    const statusFilter = sql.match(/status IN \(([^)]+)\)/)?.[1];
    const statuses = statusFilter?.match(/'([^']+)'/g)?.map((status) => status.slice(1, -1));

    assert.deepEqual(statuses, ['pending', 'matched', 'booked', 'in_transit']);
  } finally {
    queryMock.mock.restore();
  }
});

test('getShipmentHistory returns a successful empty result scoped to the requesting company', async () => {
  const queryMock = mock.method(db, 'query', async () => ({ rows: [] }));

  try {
    const history = await marketplaceRepository.getShipmentHistory('company-a');

    assert.deepEqual(history, []);
    assert.equal(queryMock.mock.callCount(), 1);
    const [sql, params] = queryMock.mock.calls[0].arguments as unknown as [string, unknown[]];
    assert.match(sql, /FROM archive_logs a/);
    assert.match(sql, /LEFT JOIN settlements s ON s\.shipment_id = a\.shipment_id/);
    assert.match(sql, /WHERE a\.company_id = \$1\s+OR a\.carrier_company_id = \$1/);
    assert.match(sql, /UNION ALL/);
    assert.match(sql, /JOIN data_collections loads/);
    assert.match(sql, /r\.props->>'status' IN \('delivered', 'completed'\)/);
    assert.match(sql, /stop\.props->>'stop_type' = 'pickup'/);
    assert.match(sql, /stop\.props->>'stop_type' = 'delivery'/);
    assert.match(sql, /stop_collection\.company_id = r\.company_id/);
    assert.match(sql, /NULLIF\(r\.props->>'driver', ''\) AS driver_name/);
    assert.match(sql, /NULLIF\(r\.props->>'load_number', ''\) AS load_number/);
    assert.deepEqual(params, ['company-a']);
  } finally {
    queryMock.mock.restore();
  }
});
