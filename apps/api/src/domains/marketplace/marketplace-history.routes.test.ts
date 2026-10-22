import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'node:net';
import { errorHandler } from '../../core/errors/errorHandler';
import { db } from '../../core/db';

test('shipment history is authenticated, company-scoped, and matched before shipment IDs', async (t) => {
  const priorSecret = process.env.JWT_SECRET;
  const priorMode = process.env.DEPLOYMENT_MODE;
  process.env.JWT_SECRET = 'marketplace-history-route-regression-test-secret';
  process.env.DEPLOYMENT_MODE = 'cloud';
  const unscopedUserId = '11111111-1111-4111-8111-111111111111';
  const memberUserId = '22222222-2222-4222-8222-222222222222';
  t.mock.method(db, 'query', async (sql: string, values: unknown[]) => {
    assert.match(sql, /FROM users WHERE id = \$1/);
    return { rows: [{ id: values[0], role: 'dispatcher', company_id: values[0] === unscopedUserId ? null : 'company-a', is_verified: true }] };
  });

  try {
    const [{ marketplaceRepository }, { marketplaceService }, { default: router }] = await Promise.all([
      import('./marketplace.repository'),
      import('./marketplace.service'),
      import('./marketplace.routes'),
    ]);
    const observedCompanies: string[] = [];
    const historyLookup = mock.method(marketplaceRepository, 'getShipmentHistory', async (companyId: string) => {
      observedCompanies.push(companyId);
      return [{
        id: 'archive-1',
        shipment_id: 'shipment-1',
        company_id: companyId,
        carrier_company_id: null,
        pickup_address: 'Ljubljana, SI',
        delivery_address: 'Munich, DE',
        cargo_type: 'Pallets',
        cargo_weight_kg: 800,
        final_status: 'delivered',
        cmr_document_url: null,
        final_rate_eur: 500,
        archived_at: new Date('2026-10-01T00:00:00Z'),
        driver_first_name: null,
        driver_last_name: null,
        vehicle_license_plate: null,
        settlement_amount: null,
        settlement_status: null,
      }];
    });
    const shipmentLookup = mock.method(marketplaceService, 'getShipment', async () => ({ id: 'history-is-not-a-shipment' } as never));

    try {
      const app = express();
      app.use('/marketplace', router);
      app.use(errorHandler);
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/marketplace/shipments/history`;
      const auth = (company_id?: string) => ({
        Authorization: `Bearer ${jwt.sign({ id: company_id ? memberUserId : unscopedUserId, role: 'admin', company_id: 'forged-company' }, process.env.JWT_SECRET!)}`,
      });

      try {
        const unauthenticated = await fetch(base);
        assert.equal(unauthenticated.status, 401);

        const withoutCompany = await fetch(base, { headers: auth() });
        assert.equal(withoutCompany.status, 403);

        const response = await fetch(base, { headers: auth('company-a') });
        assert.equal(response.status, 200);
        const records = await response.json() as Array<{ shipment_id: string }>;
        assert.equal(records[0]?.shipment_id, 'shipment-1');
        assert.deepEqual(observedCompanies, ['company-a']);
        assert.equal(shipmentLookup.mock.callCount(), 0);
      } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      historyLookup.mock.restore();
      shipmentLookup.mock.restore();
    }
  } finally {
    if (priorSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = priorSecret;
    if (priorMode === undefined) delete process.env.DEPLOYMENT_MODE;
    else process.env.DEPLOYMENT_MODE = priorMode;
  }
});
