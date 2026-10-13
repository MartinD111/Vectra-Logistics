import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, mock, test } from 'node:test';
import type { PoolClient } from 'pg';
import type { Queue } from 'bullmq';
import { db } from '../../core/db';
import * as queueModule from '../../core/queue';
import { raceLockedTransactions } from '../../core/testUtils/concurrentRace';
import { automationService } from '../workspace/automation.service';
import { AssignShipmentSchema } from './dto/assign-shipment.dto';
import { marketplaceRepository } from './marketplace.repository';
import { marketplaceService } from './marketplace.service';

interface Fixture {
  companyA: string;
  companyB: string;
  shipperUser: string;
  carrierUser: string;
  vehicleA: string;
  secondVehicleA: string;
  vehicleB: string;
  secondVehicleB: string;
  driverA: string;
  driverB: string;
  capacityId: string;
  shipmentId: string;
  shipmentIds: string[];
  userIds: string[];
  companyIds: string[];
  addShipment: (status?: string, carrierCompanyId?: string | null) => Promise<string>;
  addBooking: (options?: {
    shipmentId?: string;
    shipperCompanyId?: string;
    carrierCompanyId?: string;
    status?: string;
  }) => Promise<string>;
  cleanup: () => Promise<void>;
}

const fixtures: Fixture[] = [];

async function createFixture(
  shipmentStatus = 'pending',
  shipmentCarrierId: string | null = null,
): Promise<Fixture> {
  const companyA = randomUUID();
  const companyB = randomUUID();
  const shipperUser = randomUUID();
  const carrierUser = randomUUID();
  const vehicleA = randomUUID();
  const secondVehicleA = randomUUID();
  const vehicleB = randomUUID();
  const secondVehicleB = randomUUID();
  const driverA = randomUUID();
  const driverB = randomUUID();
  const capacityId = randomUUID();
  const userIds = [shipperUser, carrierUser];
  const companyIds = [companyA, companyB];
  const shipmentIds: string[] = [];

  await db.query(
    `INSERT INTO companies (id, name)
     VALUES ($1, $2), ($3, $4)`,
    [companyA, `Marketplace shipper ${companyA}`, companyB, `Marketplace carrier ${companyB}`],
  );
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role)
     VALUES ($1, $2, $3, 'integration-test', 'Ship', 'User', 'shipper'),
            ($4, $5, $6, 'integration-test', 'Carry', 'User', 'carrier')`,
    [shipperUser, companyA, `${shipperUser}@marketplace.test`, carrierUser, companyB, `${carrierUser}@marketplace.test`],
  );
  await db.query(
    `INSERT INTO vehicles (id, company_id, license_plate, vehicle_type, max_weight_kg, max_volume_m3, max_pallets)
     VALUES ($1, $2, 'SHIPPER-1', 'truck', 20000, 80, 30),
            ($3, $2, 'SHIPPER-2', 'truck', 20000, 80, 30),
            ($4, $5, 'CARRIER-1', 'truck', 20000, 80, 30),
            ($6, $5, 'CARRIER-2', 'truck', 20000, 80, 30)`,
    [vehicleA, companyA, secondVehicleA, vehicleB, companyB, secondVehicleB],
  );
  await db.query(
    `INSERT INTO drivers (id, company_id, first_name, last_name, status)
     VALUES ($1, $2, 'Ship', 'Driver', 'active'), ($3, $4, 'Carrier', 'Driver', 'active')`,
    [driverA, companyA, driverB, companyB],
  );
  await db.query(
    `INSERT INTO capacity_listings (
       id, user_id, vehicle_id, origin_address, origin_lat, origin_lng,
       destination_address, destination_lat, destination_lng,
       departure_time, delivery_deadline, available_weight_kg, available_volume_m3,
       available_pallets
     ) VALUES ($1, $2, $3, 'Origin', 46, 14, 'Destination', 47, 15,
               NOW(), NOW() + INTERVAL '1 day', 20000, 80, 30)`,
    [capacityId, carrierUser, vehicleB],
  );

  const addShipment = async (
    status = 'pending',
    carrierCompanyId: string | null = null,
  ): Promise<string> => {
    const shipmentId = randomUUID();
    shipmentIds.push(shipmentId);
    await db.query(
      `INSERT INTO shipments (
         id, user_id, pickup_address, pickup_lat, pickup_lng,
         delivery_address, delivery_lat, delivery_lng,
         cargo_weight_kg, delivery_deadline, status, carrier_company_id
       ) VALUES ($1, $2, 'Origin', 46, 14, 'Destination', 47, 15,
                 1000, NOW() + INTERVAL '1 day', $3, $4)`,
      [shipmentId, shipperUser, status, carrierCompanyId],
    );
    return shipmentId;
  };

  const shipmentId = await addShipment(shipmentStatus, shipmentCarrierId);
  const addBooking = async (options: {
    shipmentId?: string;
    shipperCompanyId?: string;
    carrierCompanyId?: string;
    status?: string;
  } = {}): Promise<string> => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO bookings (
         id, shipment_id, capacity_listing_id, carrier_company_id, shipper_company_id,
         agreed_price, commission_fee, status
       ) VALUES ($1, $2, $3, $4, $5, 100, 3, $6)`,
      [id, options.shipmentId ?? shipmentId, capacityId,
        options.carrierCompanyId ?? companyB, options.shipperCompanyId ?? companyA,
        options.status ?? 'confirmed'],
    );
    return id;
  };

  const fixture: Fixture = {
    companyA,
    companyB,
    shipperUser,
    carrierUser,
    vehicleA,
    secondVehicleA,
    vehicleB,
    secondVehicleB,
    driverA,
    driverB,
    capacityId,
    shipmentId,
    shipmentIds,
    userIds,
    companyIds,
    addShipment,
    addBooking,
    cleanup: async () => {
      await db.query(
        `DELETE FROM bookings WHERE shipment_id = ANY($1::uuid[]) OR capacity_listing_id = $2`,
        [shipmentIds, capacityId],
      );
      await db.query('DELETE FROM shipments WHERE id = ANY($1::uuid[])', [shipmentIds]);
      await db.query('DELETE FROM capacity_listings WHERE id = $1', [capacityId]);
      await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
      await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [companyIds]);
    },
  };
  fixtures.push(fixture);
  return fixture;
}

after(async () => {
  for (const fixture of fixtures.reverse()) await fixture.cleanup();
});

async function getShipmentState(shipmentId: string): Promise<{
  status: string;
  carrier_company_id: string | null;
}> {
  const { rows } = await db.query(
    'SELECT status, carrier_company_id FROM shipments WHERE id = $1',
    [shipmentId],
  );
  assert.equal(rows.length, 1);
  return rows[0];
}

test('booking requires one persisted accepted offer and never invents price terms', async (t) => {
  await t.test('no accepted offer leaves the shipment pending and creates no booking', async () => {
    const fixture = await createFixture();
    const before = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM bookings WHERE shipment_id = $1',
      [fixture.shipmentId],
    );

    await assert.rejects(
      () => marketplaceService.bookShipment(fixture.shipmentId, fixture.companyB),
      /cannot be booked without one accepted offer/i,
    );

    assert.deepEqual(await getShipmentState(fixture.shipmentId), {
      status: 'pending',
      carrier_company_id: null,
    });
    const after = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM bookings WHERE shipment_id = $1',
      [fixture.shipmentId],
    );
    assert.equal(after.rows[0].count, before.rows[0].count);
  });

  await t.test('one matching confirmed offer can be consumed without changing its terms', async () => {
    const fixture = await createFixture();
    const bookingId = await fixture.addBooking();

    const shipment = await marketplaceRepository.bookShipment(
      fixture.shipmentId,
      fixture.companyB,
    );

    assert.equal(shipment?.status, 'booked');
    assert.equal(shipment?.carrier_company_id, fixture.companyB);
    const { rows } = await db.query<{
      agreed_price: string;
      commission_fee: string;
      status: string;
    }>(
      'SELECT agreed_price::text, commission_fee::text, status FROM bookings WHERE id = $1',
      [bookingId],
    );
    assert.deepEqual(rows, [{ agreed_price: '100.00', commission_fee: '3.00', status: 'confirmed' }]);
  });

  await t.test('wrong-carrier and ambiguous confirmed offers leave the shipment pending', async () => {
    const wrongCarrier = await createFixture();
    await wrongCarrier.addBooking({ carrierCompanyId: wrongCarrier.companyA });
    assert.equal(await marketplaceRepository.bookShipment(
      wrongCarrier.shipmentId,
      wrongCarrier.companyB,
    ), null);
    assert.equal((await getShipmentState(wrongCarrier.shipmentId)).status, 'pending');

    const ambiguous = await createFixture();
    await ambiguous.addBooking();
    await ambiguous.addBooking();
    assert.equal(await marketplaceRepository.bookShipment(
      ambiguous.shipmentId,
      ambiguous.companyB,
    ), null);
    assert.equal((await getShipmentState(ambiguous.shipmentId)).status, 'pending');
  });
});

async function getAssignmentRows(shipmentId: string): Promise<Array<Record<string, unknown>>> {
  const { rows } = await db.query(
    `SELECT shipment_id, vehicle_id, driver_id, carrier_company_id, booking_id, assigned_by
     FROM shipment_assignments WHERE shipment_id = $1`,
    [shipmentId],
  );
  return rows;
}

async function getAssignmentEvents(shipmentId: string): Promise<Array<Record<string, unknown>>> {
  const { rows } = await db.query(
    `SELECT tenant_id, actor_id, event_name, object_type, object_id, payload
     FROM event_outbox WHERE object_id = $1 AND event_name = 'marketplace.shipment.assigned'`,
    [shipmentId],
  );
  return rows;
}

async function runAssignmentTransaction(
  client: PoolClient,
  fixture: Fixture,
  vehicleId: string,
  driverId: string | null,
): Promise<unknown> {
  await client.query('BEGIN');
  try {
    const result = await marketplaceRepository.assignShipmentToVehicleWithClient(
      client,
      fixture.shipmentId,
      { vehicle_id: vehicleId, driver_id: driverId },
      fixture.companyA,
      fixture.shipperUser,
    );
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function installFailureTrigger(
  table: 'shipment_assignments' | 'event_outbox',
  fixture: Fixture,
): Promise<() => Promise<void>> {
  const suffix = randomUUID().replace(/-/g, '');
  const functionName = `fail_marketplace_assignment_${suffix}`;
  const triggerName = `fail_marketplace_assignment_${suffix}`;
  const condition = table === 'shipment_assignments'
    ? `NEW.shipment_id = '${fixture.shipmentId}'::uuid`
    : `NEW.object_id = '${fixture.shipmentId}'::uuid AND NEW.event_name = 'marketplace.shipment.assigned'`;
  await db.query(
    `CREATE FUNCTION public.${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
     BEGIN
       IF ${condition} THEN RAISE EXCEPTION 'injected Marketplace assignment failure'; END IF;
       RETURN NEW;
     END $$`,
  );
  await db.query(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON ${table}
                  FOR EACH ROW EXECUTE FUNCTION public.${functionName}()`);
  return async () => {
    await db.query(`DROP TRIGGER IF EXISTS ${triggerName} ON ${table}`);
    await db.query(`DROP FUNCTION IF EXISTS public.${functionName}()`);
  };
}

test('migration 091 provisions the persisted Marketplace assignment contract after migration 090', async () => {
  const ledger = await db.query<{ filename: string }>(
    `SELECT filename FROM schema_migrations WHERE filename IN (
       '090_webhook_event_receipts.sql', '091_marketplace_shipment_assignment_contract.sql'
     ) ORDER BY filename`,
  );
  assert.deepEqual(ledger.rows.map((row) => row.filename), [
    '090_webhook_event_receipts.sql',
    '091_marketplace_shipment_assignment_contract.sql',
  ]);

  const columns = await db.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name IN ('shipments', 'shipment_assignments')`,
  );
  const columnSet = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));
  for (const name of [
    'shipments.carrier_company_id',
    'shipment_assignments.shipment_id',
    'shipment_assignments.vehicle_id',
    'shipment_assignments.driver_id',
    'shipment_assignments.carrier_company_id',
    'shipment_assignments.booking_id',
    'shipment_assignments.assigned_by',
  ]) assert.ok(columnSet.has(name), `expected migrated column ${name}`);

  const status = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname = 'shipment_status' AND e.enumlabel = 'assigned'
     ) AS exists`,
  );
  assert.equal(status.rows[0].exists, true);
});

test('same-company assignment needs owned IDs and atomically persists shipment, relationship, and event', async () => {
  const fixture = await createFixture();
  const result = await marketplaceRepository.assignShipmentToVehicle(
    fixture.shipmentId,
    { vehicle_id: fixture.vehicleA, driver_id: fixture.driverA },
    fixture.companyA,
    fixture.shipperUser,
  );

  assert.equal(result?.status, 'assigned');
  assert.equal(result?.carrier_company_id, fixture.companyA);
  assert.deepEqual(await getShipmentState(fixture.shipmentId), {
    status: 'assigned',
    carrier_company_id: fixture.companyA,
  });
  assert.deepEqual(await getAssignmentRows(fixture.shipmentId), [{
    shipment_id: fixture.shipmentId,
    vehicle_id: fixture.vehicleA,
    driver_id: fixture.driverA,
    carrier_company_id: fixture.companyA,
    booking_id: null,
    assigned_by: fixture.shipperUser,
  }]);
  const [event] = await getAssignmentEvents(fixture.shipmentId);
  assert.ok(event);
  assert.equal(event.tenant_id, fixture.companyA);
  assert.equal(event.actor_id, fixture.shipperUser);
  assert.equal(event.object_type, 'shipment');
  assert.deepEqual(event.payload, {
    shipment_id: fixture.shipmentId,
    vehicle_id: fixture.vehicleA,
    driver_id: fixture.driverA,
    carrier_company_id: fixture.companyA,
    booking_id: null,
  });
  assert.equal('client_id' in (event.payload as Record<string, unknown>), false);
});

test('assignment communications are tenant-scoped and accept nullable driver/booking metadata', async () => {
  const fixture = await createFixture();
  await marketplaceRepository.assignShipmentToVehicle(
    fixture.shipmentId,
    { vehicle_id: fixture.vehicleA },
    fixture.companyA,
    fixture.shipperUser,
  );

  const originalGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const allowed = await automationService.prepareAssignmentCommunications(
      fixture.shipmentId,
      fixture.companyA,
    );
    assert.equal(allowed.aiGenerated, false);
    assert.match(allowed.whatsapp.text, /SHIPPER-1/);
    assert.match(allowed.whatsapp.text, /Driver/);

    const denied = await automationService.prepareAssignmentCommunications(
      fixture.shipmentId,
      randomUUID(),
    );
    assert.equal(denied.whatsapp.text, '');
    assert.equal(denied.outlook.body, '');
  } finally {
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
  }
});

test('queue and communications run only after the assignment transaction commits', async () => {
  const fixture = await createFixture();
  let queueCalls = 0;
  let communicationCalls = 0;
  const queueStub = mock.method(queueModule, 'getQueue', () => ({
    add: async (name: string, payload: Record<string, unknown>) => {
      queueCalls += 1;
      assert.equal(name, 'evaluate-assignment');
      assert.equal(payload.shipmentId, fixture.shipmentId);
      assert.equal((await getShipmentState(fixture.shipmentId)).status, 'assigned');
      assert.equal((await getAssignmentRows(fixture.shipmentId)).length, 1);
      assert.equal((await getAssignmentEvents(fixture.shipmentId)).length, 1);
      return {};
    },
  } as unknown as Queue));
  const communicationsStub = mock.method(
    automationService,
    'prepareAssignmentCommunications',
    async (shipmentId: string, companyId: string) => {
      communicationCalls += 1;
      assert.equal(shipmentId, fixture.shipmentId);
      assert.equal(companyId, fixture.companyA);
      assert.equal((await getShipmentState(fixture.shipmentId)).status, 'assigned');
      assert.equal((await getAssignmentRows(fixture.shipmentId)).length, 1);
      assert.equal((await getAssignmentEvents(fixture.shipmentId)).length, 1);
      return null;
    },
  );

  try {
    await marketplaceService.assignShipment(
      fixture.companyA,
      fixture.shipmentId,
      { vehicle_id: fixture.vehicleA },
      fixture.shipperUser,
    );
  } finally {
    queueStub.mock.restore();
    communicationsStub.mock.restore();
  }
  assert.equal(queueCalls, 1);
  assert.equal(communicationCalls, 1);
});

test('cross-company assignment accepts only the exact confirmed booking carrier resources', async () => {
  const fixture = await createFixture('booked', undefined);
  const bookingId = await fixture.addBooking();
  await db.query('UPDATE shipments SET carrier_company_id = $2 WHERE id = $1', [
    fixture.shipmentId, fixture.companyB,
  ]);

  const result = await marketplaceRepository.assignShipmentToVehicle(
    fixture.shipmentId,
    { vehicle_id: fixture.vehicleB, driver_id: fixture.driverB, booking_id: bookingId },
    fixture.companyB,
    fixture.carrierUser,
  );

  assert.equal(result?.status, 'assigned');
  assert.equal(result?.carrier_company_id, fixture.companyB);
  assert.equal((await getAssignmentRows(fixture.shipmentId))[0].booking_id, bookingId);
  const [event] = await getAssignmentEvents(fixture.shipmentId);
  assert.equal(event.tenant_id, fixture.companyA, 'durable assignment intent is scoped to the shipment owner');
  assert.equal(event.actor_id, fixture.carrierUser);
});

test('foreign vehicle, foreign driver, and unverified legacy assignment fail without mutation', async () => {
  const foreignVehicle = await createFixture('booked', null);
  await foreignVehicle.addBooking();
  await db.query('UPDATE shipments SET carrier_company_id = $2 WHERE id = $1', [
    foreignVehicle.shipmentId, foreignVehicle.companyB,
  ]);
  assert.equal(await marketplaceRepository.assignShipmentToVehicle(
    foreignVehicle.shipmentId,
    { vehicle_id: foreignVehicle.vehicleA },
    foreignVehicle.companyB,
    foreignVehicle.carrierUser,
  ), null);
  assert.equal((await getShipmentState(foreignVehicle.shipmentId)).status, 'booked');
  assert.deepEqual(await getAssignmentRows(foreignVehicle.shipmentId), []);
  assert.deepEqual(await getAssignmentEvents(foreignVehicle.shipmentId), []);

  const foreignDriver = await createFixture('booked', null);
  await foreignDriver.addBooking();
  await db.query('UPDATE shipments SET carrier_company_id = $2 WHERE id = $1', [
    foreignDriver.shipmentId, foreignDriver.companyB,
  ]);
  assert.equal(await marketplaceRepository.assignShipmentToVehicle(
    foreignDriver.shipmentId,
    { vehicle_id: foreignDriver.vehicleB, driver_id: foreignDriver.driverA },
    foreignDriver.companyB,
    foreignDriver.carrierUser,
  ), null);
  assert.equal((await getShipmentState(foreignDriver.shipmentId)).status, 'booked');
  assert.deepEqual(await getAssignmentRows(foreignDriver.shipmentId), []);
  assert.deepEqual(await getAssignmentEvents(foreignDriver.shipmentId), []);

  const legacy = await createFixture();
  await db.query(
    `INSERT INTO shipment_assignments (shipment_id, vehicle_id, assigned_at)
     VALUES ($1, NULL, NOW())`,
    [legacy.shipmentId],
  );
  assert.equal(await marketplaceRepository.assignShipmentToVehicle(
    legacy.shipmentId,
    { vehicle_id: legacy.vehicleA },
    legacy.companyA,
    legacy.shipperUser,
  ), null);
  assert.equal((await getShipmentState(legacy.shipmentId)).status, 'pending');
  assert.equal((await getAssignmentRows(legacy.shipmentId))[0].vehicle_id, null);
  assert.deepEqual(await getAssignmentEvents(legacy.shipmentId), []);
});

test('absent, cancelled, mismatched, and ambiguous bookings cannot authorize a cross-company assignment', async (t) => {
  const cases: Array<{
    name: string;
    booking?: 'cancelled' | 'wrong-shipment' | 'wrong-shipper' | 'wrong-carrier' | 'ambiguous' | 'correct' | 'wrong-booking-id';
    shipmentCarrier?: 'wrong';
  }> = [
    { name: 'absent booking' },
    { name: 'cancelled booking', booking: 'cancelled' },
    { name: 'wrong shipment booking', booking: 'wrong-shipment' },
    { name: 'provided booking ID belongs to another shipment', booking: 'wrong-booking-id' },
    { name: 'wrong shipper booking', booking: 'wrong-shipper' },
    { name: 'wrong carrier booking', booking: 'wrong-carrier' },
    { name: 'inconsistent shipment carrier', booking: 'correct', shipmentCarrier: 'wrong' },
    { name: 'ambiguous matching bookings', booking: 'ambiguous' },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      const fixture = await createFixture('booked', null);
      await db.query('UPDATE shipments SET carrier_company_id = $2 WHERE id = $1', [
        fixture.shipmentId,
        scenario.shipmentCarrier === 'wrong' ? fixture.companyA : fixture.companyB,
      ]);
      if (scenario.booking === 'cancelled') await fixture.addBooking({ status: 'cancelled' });
      if (scenario.booking === 'wrong-shipment') {
        const otherShipmentId = await fixture.addShipment('booked', fixture.companyB);
        await fixture.addBooking({ shipmentId: otherShipmentId });
      }
      if (scenario.booking === 'wrong-shipper') await fixture.addBooking({ shipperCompanyId: fixture.companyB });
      if (scenario.booking === 'wrong-carrier') await fixture.addBooking({ carrierCompanyId: fixture.companyA });
      if (scenario.booking === 'correct') await fixture.addBooking();
      let providedBookingId: string | undefined;
      if (scenario.booking === 'wrong-booking-id') {
        await fixture.addBooking();
        const otherShipmentId = await fixture.addShipment('booked', fixture.companyB);
        providedBookingId = await fixture.addBooking({ shipmentId: otherShipmentId });
      }
      if (scenario.booking === 'ambiguous') {
        await fixture.addBooking();
        await fixture.addBooking();
      }

      assert.equal(await marketplaceRepository.assignShipmentToVehicle(
        fixture.shipmentId,
        { vehicle_id: fixture.vehicleB, booking_id: providedBookingId },
        fixture.companyB,
        fixture.carrierUser,
      ), null);
      assert.equal((await getShipmentState(fixture.shipmentId)).status, 'booked');
      assert.deepEqual(await getAssignmentRows(fixture.shipmentId), []);
      assert.deepEqual(await getAssignmentEvents(fixture.shipmentId), []);
    });
  }
});

test('invalid or missing resource IDs are rejected before any assignment write', async () => {
  const fixture = await createFixture();
  assert.equal(AssignShipmentSchema.safeParse({}).success, false);
  assert.equal(AssignShipmentSchema.safeParse({ vehicle_id: 'not-a-uuid' }).success, false);
  assert.equal(AssignShipmentSchema.safeParse({ vehicle_id: fixture.vehicleA, driver_id: 'bad' }).success, false);
  assert.equal(AssignShipmentSchema.safeParse({ vehicle_id: fixture.vehicleA, booking_id: 'bad' }).success, false);
  assert.equal((await getShipmentState(fixture.shipmentId)).status, 'pending');
  assert.deepEqual(await getAssignmentRows(fixture.shipmentId), []);
  assert.deepEqual(await getAssignmentEvents(fixture.shipmentId), []);
});

test('concurrent assignments serialize so one resource relationship and event survive', async () => {
  const fixture = await createFixture();
  const race = await raceLockedTransactions(
    db,
    (client) => runAssignmentTransaction(client, fixture, fixture.vehicleA, fixture.driverA),
    (client) => runAssignmentTransaction(client, fixture, fixture.secondVehicleA, null),
  );

  assert.equal([race.resultA, race.resultB].filter(Boolean).length, 1);
  assert.equal((await getShipmentState(fixture.shipmentId)).status, 'assigned');
  assert.equal((await getAssignmentRows(fixture.shipmentId)).length, 1);
  assert.equal((await getAssignmentEvents(fixture.shipmentId)).length, 1);
});

test('assignment-row and outbox failures roll back shipment, relation, and event writes', async (t) => {
  for (const table of ['shipment_assignments', 'event_outbox'] as const) {
    await t.test(`${table} insert failure`, async () => {
      const fixture = await createFixture();
      const removeTrigger = await installFailureTrigger(table, fixture);
      try {
        await assert.rejects(marketplaceRepository.assignShipmentToVehicle(
          fixture.shipmentId,
          { vehicle_id: fixture.vehicleA, driver_id: fixture.driverA },
          fixture.companyA,
          fixture.shipperUser,
        ));
      } finally {
        await removeTrigger();
      }
      assert.deepEqual(await getShipmentState(fixture.shipmentId), {
        status: 'pending',
        carrier_company_id: null,
      });
      assert.deepEqual(await getAssignmentRows(fixture.shipmentId), []);
      assert.deepEqual(await getAssignmentEvents(fixture.shipmentId), []);
    });
  }
});
