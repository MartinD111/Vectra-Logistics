import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { ediRepository } from '../edi/edi.repository';
import { billingRepository, ClientRecord } from '../billing/billing.repository';
import { edi204Service } from '../edi/edi204.service';
import { edi990Service } from '../edi/edi990.service';
import { edi214Service } from '../edi/edi214.service';
import { edi210Service } from '../edi/edi210.service';
import { dispatchService } from './dispatch.service';
import { telematicsService } from './telematics.service';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { dispatchPacketService } from '../tendering/dispatch-packet.service';
import type { CollectionRecordRow, DataCollectionRow } from '../records/records.types';
import type { EdiTransactionRow } from '../edi/edi.types';
import type { LoadTender } from '../tendering/tendering.types';

function createMockCollection(id: string, name: string): DataCollectionRow {
  return {
    id,
    company_id: 'company-v10-e2e',
    project_id: null,
    folder_id: null,
    name,
    schema: [],
    created_by: 'user-e2e',
    created_at: new Date(),
    updated_at: new Date(),
    archived_at: null,
  };
}

function createMockRecord(
  id: string,
  collectionId: string,
  props: Record<string, unknown> = {},
): CollectionRecordRow {
  return {
    id,
    company_id: 'company-v10-e2e',
    collection_id: collectionId,
    parent_record_id: null,
    props,
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-e2e',
    created_at: new Date(),
    updated_at: new Date(),
  };
}

describe('Vertical Slice End-to-End Integration Test Suite (Phase 72 / VERIF-01)', () => {
  const companyId = 'company-v10-e2e';
  const collections: Record<string, DataCollectionRow> = {
    Loads: createMockCollection('col-loads', 'Loads'),
    Stops: createMockCollection('col-stops', 'Stops'),
    Shipments: createMockCollection('col-shipments', 'Shipments'),
    Carriers: createMockCollection('col-carriers', 'Carriers'),
    Drivers: createMockCollection('col-drivers', 'Drivers'),
    Vehicles: createMockCollection('col-vehicles', 'Vehicles'),
  };

  const inMemoryRecords = new Map<string, CollectionRecordRow>();
  const inMemoryTransactions = new Map<string, EdiTransactionRow>();
  const inMemoryClients = new Map<string, ClientRecord>();
  const inMemoryLoadTenders: LoadTender[] = [];
  const capturedOutboxEvents: Array<{
    eventName: string;
    tenantId: string;
    objectType: string;
    objectId: string;
    payload: Record<string, unknown>;
  }> = [];

  beforeEach(() => {
    inMemoryRecords.clear();
    inMemoryTransactions.clear();
    inMemoryClients.clear();
    inMemoryLoadTenders.length = 0;
    capturedOutboxEvents.length = 0;

    // Seed mock carrier
    const carrierRecord = createMockRecord('carrier-vectra-1', collections.Carriers.id, {
      name: 'Vectra Fleet Express',
      scac: 'VECT',
      dot_number: '1234567',
      status: 'active',
    });
    inMemoryRecords.set(carrierRecord.id, carrierRecord);

    // Mock recordsRepository
    mock.method(recordsRepository, 'findCollection', async (id: string) => {
      return Object.values(collections).find((collection) => collection.id === id) ?? null;
    });
    mock.method(recordsRepository, 'listCollections', async (cid: string) => {
      return Object.values(collections);
    });

    mock.method(recordsRepository, 'createRecord', async (cid: string, input: any) => {
      const id = input.id || `rec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const rec = createMockRecord(id, input.collectionId || input.collection_id, input.props || {});
      inMemoryRecords.set(id, rec);
      return rec;
    });

    mock.method(recordsRepository, 'updateRecord', async (id: string, cid: string, patch: any) => {
      const existing = inMemoryRecords.get(id);
      if (!existing) return null;
      const updated: CollectionRecordRow = {
        ...existing,
        props: patch.props ? { ...existing.props, ...patch.props } : existing.props,
        updated_at: new Date(),
      };
      inMemoryRecords.set(id, updated);
      return updated;
    });

    mock.method(recordsRepository, 'findRecord', async (id: string, cid: string) => {
      return inMemoryRecords.get(id) || null;
    });

    mock.method(recordsRepository, 'listRecords', async (collId: string, cid: string) => {
      return Array.from(inMemoryRecords.values()).filter((r) => r.collection_id === collId);
    });

    // Mock ediRepository
    mock.method(ediRepository, 'createTransaction', async (tx: any) => {
      const id = `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const row: EdiTransactionRow = {
        id,
        company_id: tx.company_id,
        transaction_type: tx.transaction_type,
        direction: tx.direction,
        status: tx.status,
        control_number: tx.control_number,
        sender_id: tx.sender_id || null,
        receiver_id: tx.receiver_id || null,
        carrier_scac: tx.carrier_scac || null,
        load_id: tx.load_id || null,
        raw_edi: tx.raw_edi,
        parsed_payload: tx.parsed_payload || {},
        ack_status: tx.ack_status || 'unacknowledged',
        errors: tx.errors || [],
        created_at: new Date(),
        updated_at: new Date(),
      };
      inMemoryTransactions.set(id, row);
      return row;
    });

    mock.method(ediRepository, 'findTransactionById', async (id: string, cid: string) => {
      return inMemoryTransactions.get(id) || null;
    });

    mock.method(ediRepository, 'listTransactions', async (cid: string, filters: any) => {
      const all = Array.from(inMemoryTransactions.values()).filter((t) => t.company_id === cid);
      return { transactions: all, total: all.length };
    });

    // Mock billingRepository
    mock.method(billingRepository, 'findClient', async (id: string, cid: string) => {
      return inMemoryClients.get(id) || null;
    });
    mock.method(billingRepository, 'findCreditClient', async (id: string, cid: string) => {
      const client = inMemoryClients.get(id);
      return client?.company_id === cid ? client : null;
    });
    mock.method(billingRepository, 'listCreditInvoices', async () => []);
    inMemoryClients.set('client-acme-eu', {
      id: 'client-acme-eu', company_id: companyId, name: 'Acme European Shipper', country: 'SI',
      vat_id: 'SI12345678', email: 'billing@acme.si', credit_limit: 25000, outstanding_balance: 9000,
      default_rate_eur: 2450, notes: null, created_at: new Date(), updated_at: new Date(),
    });

    mock.method(billingRepository, 'createInvoice', async (data: any) => {
      return {
        id: `inv-${Date.now()}`,
        company_id: data.companyId,
        client_id: data.clientId,
        pod_request_id: data.podRequestId,
        number: data.number,
        status: 'draft',
        description: data.description,
        amount_net: data.amountNet,
        vat_treatment: data.vatTreatment,
        vat_rate: data.vatRate,
        vat_amount: data.vatAmount,
        amount_total: data.amountTotal,
        vat_note: data.vatNote,
        pod_url: data.podUrl,
        due_at: data.dueAt,
        approved_at: null,
        paid_at: null,
        created_at: new Date(),
        updated_at: new Date(),
        load_id: data.loadId ?? null,
        edi_transaction_id: data.ediTransactionId ?? null,
        freight_charge: data.freightCharge ?? 0,
        fuel_surcharge: data.fuelSurcharge ?? 0,
        accessorial_charges: data.accessorialCharges || [],
        line_items: data.lineItems || [],
        carrier_scac: data.carrierScac ?? null,
        bill_to_name: data.billToName ?? null,
        bill_to_address: data.billToAddress ?? null,
        payment_terms: data.paymentTerms ?? 'PP',
      };
    });

    // Mock db client & query for durable outbox & company queries
    const mockDbClient = {
      query: mock.fn(async (sql: string, params?: any[]) => {
        if (sql.includes('FROM collection_records r')) {
          const record = inMemoryRecords.get(params?.[0]);
          return { rows: record?.company_id === params?.[1] ? [record] : [] };
        }
        if (sql.includes('FROM load_tenders') && sql.includes('FOR UPDATE')) {
          return { rows: inMemoryLoadTenders.filter(row => row.company_id === params?.[0] && row.load_id === params?.[1]).map(row => ({ ...row })) };
        }
        if (sql.includes('SELECT * FROM load_tenders WHERE id = $1')) {
          const tender = inMemoryLoadTenders.find(
            (row) => row.id === params?.[0] && row.company_id === params?.[1]
          );
          return { rows: tender ? [{ ...tender }] : [] };
        }
        if (sql.includes("UPDATE load_tenders") && sql.includes("SET status = 'accepted'")) {
          const tender = inMemoryLoadTenders.find((row) => row.id === params?.[0]);
          if (!tender || tender.status !== 'offered') return { rows: [] };
          tender.status = 'accepted';
          tender.responded_at = new Date().toISOString();
          tender.updated_at = tender.responded_at;
          return { rows: [{ ...tender }] };
        }
        if (sql.includes('INSERT INTO event_outbox')) {
          const payload = typeof params?.[11] === 'string' ? JSON.parse(params[11]) : params?.[11];
          capturedOutboxEvents.push({
            eventName: params?.[2],
            tenantId: params?.[1],
            objectType: params?.[5],
            objectId: params?.[6],
            payload,
          });
          return { rows: [{ id: `outbox-${Date.now()}` }] };
        }
        return { rows: [] };
      }),
      release: mock.fn(),
    };

    mock.method(db, 'connect', async () => mockDbClient);
    mock.method(db, 'query', async (sql: string, params?: any[]) => {
      if (sql.includes('SELECT company_id, load_id FROM load_tenders')) {
        const tender = inMemoryLoadTenders.find(row => row.id === params?.[0] && row.company_id === params?.[1]);
        return { rows: tender ? [tender] : [] };
      }
      if (sql.includes('SELECT * FROM load_tenders')) {
        const [tenantId, loadId, carrierScac, carrierId] = params || [];
        const matching = inMemoryLoadTenders.filter(
          (row) =>
            row.company_id === tenantId &&
            row.load_id === loadId &&
            (row.carrier_scac === carrierScac || row.carrier_id === carrierId)
        );
        const rows = sql.includes("status = 'offered'")
          ? matching.filter((row) => row.status === 'offered')
          : matching;
        return { rows: rows.map((row) => ({ ...row })) };
      }
      if (sql.includes('UPDATE load_tenders SET edi_990_transaction_id')) {
        const tender = inMemoryLoadTenders.find((row) => row.id === params?.[1]);
        if (tender) tender.edi_990_transaction_id = params?.[0];
        return { rows: [] };
      }
      if (sql.includes('SELECT country FROM companies')) {
        return { rows: [{ country: 'SI' }] };
      }
      if (sql.includes('SELECT id, name FROM drivers')) {
        return { rows: [{ id: params?.[0] || 'driver-1', name: 'Janez Novak' }] };
      }
      return { rows: [] };
    });
    mock.method(tenderingWorker, 'cancelTenderTimeout', async () => false);
    mock.method(dispatchPacketService, 'generateAndTransmitPacket', async () => ({ success: true } as any));
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('executes full vertical slice: 204 Ingestion → 990 Acceptance → Credit Guard → Dispatch → Telematics/AETR → 214 Tracking → Delivery → 210 Invoice', async () => {
    // ─────────────────────────────────────────────────────────────────────────
    // STEP 1: Ingest Inbound EDI 204 Load Tender from Shipper
    // ─────────────────────────────────────────────────────────────────────────
    const rawEdi204 = [
      'ISA*00*          *00*          *ZZ*ACMELOGISTICS  *ZZ*VECTRAPLATFORM *260905*0800*U*00401*000000001*0*P*:~',
      'GS*SM*ACMELOGISTICS*VECTRAPLATFORM*20260905*0800*1*X*004010~',
      'ST*204*0001~',
      'B2**VECT**LD-V10-E2E**PP~',
      'B2A*00*LT~',
      'L11*PO-V10-9901*PO~',
      'G62*10*20260905*I*0800~',
      'N1*SH*Acme Continental Shipper*93*SH-01~',
      'N3*Vojkovo Nabrezje 38~',
      'N4*Koper**6000*SVN~',
      'S5*1*LD*24000*K*33*PL~',
      'G62*10*20260905*U*0900~',
      'N1*SF*Koper Port Facility 4~',
      'N3*Terminal C1~',
      'N4*Koper**6000*SVN~',
      'OID*ORD-V10-101**24000*K*33*PL~',
      'S5*2*UL*24000*K*33*PL~',
      'G62*68*20260906*U*1500~',
      'N1*ST*Munich Distribution Depot~',
      'N3*Industriestrasse 42~',
      'N4*Munich*BY*80331*DEU~',
      'L3*24000*G***2450.00~',
      'SE*20*0001~',
      'GE*1*1~',
      'IEA*1*000000001~',
    ].join('\n');

    const importResult = await edi204Service.parseAndImport204(companyId, rawEdi204);
    assert.equal(importResult.success, true);
    assert.ok(importResult.load_id, 'Load record ID must be returned');
    assert.equal(importResult.load_number, 'LD-V10-E2E');
    assert.equal(importResult.stop_ids.length, 2, 'Must create 2 stops');

    const createdLoad = inMemoryRecords.get(importResult.load_id);
    assert.ok(createdLoad, 'Load must be persisted in records');
    assert.equal(createdLoad.props.status, 'draft', 'New inbound tender starts in draft status');
    assert.equal(createdLoad.props.tender_status, 'tendered', 'Tender status set to tendered');
    // Acceptance now enforces the same credit guard inside the load transaction.
    createdLoad.props.client = 'client-acme-eu';

    const pickupStopId = importResult.stop_ids[0];
    const deliveryStopId = importResult.stop_ids[1];
    const pickupStop = inMemoryRecords.get(pickupStopId);
    const deliveryStop = inMemoryRecords.get(deliveryStopId);

    assert.equal(pickupStop?.props.stop_type, 'pickup');
    assert.equal(pickupStop?.props.location_name, 'Koper Port Facility 4');
    assert.equal(pickupStop?.props.status, 'pending');

    assert.equal(deliveryStop?.props.stop_type, 'delivery');
    assert.equal(deliveryStop?.props.location_name, 'Munich Distribution Depot');
    assert.equal(deliveryStop?.props.status, 'pending');

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 2: Ingest Inbound EDI 990 Response (Carrier Accepts Load)
    // ─────────────────────────────────────────────────────────────────────────
    const rawEdi990Accept = [
      'ISA*00*          *00*          *ZZ*VECT           *ZZ*VECTRAPLATFORM *260905*0830*U*00401*000000002*0*P*:~',
      'GS*GF*VECT*VECTRAPLATFORM*20260905*0830*2*X*004010~',
      'ST*990*0002~',
      'B1*VECT*LD-V10-E2E*20260905*A~',
      'N9*CN*CR-V10-E2E~',
      'K1*Accepted: Truck and Driver allocated for Koper pickup~',
      'SE*6*0002~',
      'GE*1*2~',
      'IEA*1*000000002~',
    ].join('\n');

    inMemoryLoadTenders.push({
      id: 'tender-v10-e2e',
      company_id: companyId,
      load_id: importResult.load_id,
      carrier_id: 'carrier-vectra-1',
      carrier_scac: 'VECT',
      rank_order: 1,
      status: 'offered',
      offered_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      timeout_minutes: 30,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const responseResult = await edi990Service.processInbound990(companyId, rawEdi990Accept);
    assert.equal(responseResult.success, true);
    assert.equal(responseResult.action, 'A', 'Action must be Acceptance');
    assert.equal(responseResult.tender_status, 'accepted');
    assert.equal(responseResult.lifecycle_status, 'assigned');

    const tenderAcceptedLoad = inMemoryRecords.get(importResult.load_id);
    assert.equal(tenderAcceptedLoad?.props.tender_status, 'accepted');
    assert.equal(inMemoryLoadTenders[0].status, 'accepted');

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 3: Credit Risk Semaphore & Dispatch Guard (HTTP 403 Enforcement)
    // ─────────────────────────────────────────────────────────────────────────
    const clientId = 'client-acme-eu';
    // Seed client near credit limit: Outstanding 9,000 EUR, Limit 10,000 EUR
    // New Load Agreed Rate is 2,450 EUR -> Total exposure 11,450 EUR > 10,000 EUR (Over Limit!)
    inMemoryClients.set(clientId, {
      id: clientId,
      company_id: companyId,
      name: 'Acme European Shipper',
      country: 'SI',
      vat_id: 'SI12345678',
      email: 'billing@acme.si',
      credit_limit: 10000.0,
      outstanding_balance: 9000.0,
      default_rate_eur: 2450.0,
      notes: null,
      created_at: new Date(),
      updated_at: new Date(),
    });

    // Attempt assignment on over-limit client -> MUST throw AppError 403
    await assert.rejects(
      async () => {
        await dispatchService.assignEquipmentAndDriver(
          companyId,
          importResult.load_id,
          {
            client_id: clientId,
            agreed_rate: 2450.0,
            carrier_name: 'Vectra Fleet Express',
            driver_name: 'Janez Novak',
            tractor_plate: 'LJ-VF-101',
            trailer_plate: 'LJ-TR-902',
          },
          'dispatcher-user-1',
        );
      },
      (err: any) => {
        assert.ok(err instanceof AppError, 'Error must be AppError instance');
        assert.equal(err.status, 403, 'Must throw HTTP 403 Forbidden on credit limit violation');
        assert.equal(err.code, 'credit_limit_exceeded');
        assert.match(err.message, /credit limit.*exceeded/i);
        return true;
      },
      'Dispatch service must block over-limit client with HTTP 403',
    );

    // Client raises credit limit to 25,000 EUR (or settles invoices)
    const client = inMemoryClients.get(clientId)!;
    client.credit_limit = 25000.0;
    inMemoryClients.set(clientId, client);

    // Re-attempt assignment -> MUST succeed and emit dispatch.load.assigned
    const assignResult = await dispatchService.assignEquipmentAndDriver(
      companyId,
      importResult.load_id,
      {
        client_id: clientId,
        agreed_rate: 2450.0,
        carrier_name: 'Vectra Fleet Express',
        driver_name: 'Janez Novak',
        driver_email: 'janez.novak@vectra.local',
        tractor_plate: 'LJ-VF-101',
        trailer_plate: 'LJ-TR-902',
      },
      'dispatcher-user-1',
    );

    assert.ok(assignResult.load);
    assert.equal(assignResult.load.props.status, 'assigned');
    assert.equal(assignResult.load.props.carrier, 'Vectra Fleet Express');
    assert.equal(assignResult.load.props.tractor_plate, 'LJ-VF-101');
    assert.equal(assignResult.load.props.driver, 'Janez Novak');

    // Verify outbox event
    const assignedEvent = capturedOutboxEvents.find((e) => e.eventName === 'dispatch.load.assigned');
    assert.ok(assignedEvent, 'dispatch.load.assigned durable outbox event must be emitted');
    assert.equal(assignedEvent.objectId, importResult.load_id);
    assert.equal(assignedEvent.payload.tractor_plate, 'LJ-VF-101');

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 4: Dispatch Lifecycle Transition & Notification Event
    // ─────────────────────────────────────────────────────────────────────────
    const dispatchedLoad = await dispatchService.transitionLoadStatus(
      companyId,
      importResult.load_id,
      'dispatched',
      'Driver en route to Koper Port Terminal',
      'dispatcher-user-1',
    );
    assert.ok(dispatchedLoad);
    assert.equal(dispatchedLoad.props.status, 'dispatched');

    const dispatchedEvent = capturedOutboxEvents.find((e) => e.eventName === 'dispatch.load.dispatched');
    assert.ok(dispatchedEvent, 'dispatch.load.dispatched durable outbox event must be emitted');
    assert.equal(dispatchedEvent.objectId, importResult.load_id);

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 5: Telematics Geofence Arrival/Departure & Tachograph (AETR) Check
    // ─────────────────────────────────────────────────────────────────────────
    // Stop 1 entered geofence -> Arrived
    await dispatchService.updateStopStatus(companyId, pickupStopId, 'arrived', true);
    let currentPickup = inMemoryRecords.get(pickupStopId);
    assert.equal(currentPickup?.props.status, 'arrived');

    // Stop 1 exited geofence -> Departed
    await dispatchService.updateStopStatus(companyId, pickupStopId, 'departed', true);
    currentPickup = inMemoryRecords.get(pickupStopId);
    assert.equal(currentPickup?.props.status, 'departed');

    // Verify AETR Tachograph Driving Compliance
    const driverCompliance = await telematicsService.getDriverCompliance(companyId, 'driver-1');
    assert.ok(driverCompliance, 'Driver compliance record must be calculated');
    assert.equal(driverCompliance.driver_name, 'Janez Novak');
    assert.ok(['ok', 'warning', 'violation'].includes(driverCompliance.status));
    assert.ok(typeof driverCompliance.continuous_drive_min === 'number');
    assert.ok(typeof driverCompliance.remaining_continuous_min === 'number');

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 6: EDI 214 Shipment Status Exchange (Milestone Tracking)
    // ─────────────────────────────────────────────────────────────────────────
    const edi214Result = await edi214Service.generateOutbound214(companyId, importResult.load_id, {
      statusCode: 'AF',
      remarks: 'Departed pickup terminal / facility',
      city: 'Koper',
      country: 'SVN',
    });

    assert.ok(edi214Result.rawEdi.includes('ST*214*'), 'Must contain 214 transaction header');
    assert.ok(edi214Result.rawEdi.includes('B10*'), 'Must contain B10 shipment identifier');
    assert.ok(edi214Result.rawEdi.includes('AT7*AF*'), 'Must contain AT7 milestone AF (Departed)');
    assert.ok(edi214Result.rawEdi.includes('MS1*Koper**SVN~') || edi214Result.rawEdi.includes('MS1*Koper'), 'Must contain MS1 location');

    // Transition load to in_transit
    const inTransitLoad = await dispatchService.transitionLoadStatus(
      companyId,
      importResult.load_id,
      'in_transit',
      'Departed Koper on corridor route A1/A10 toward Munich',
    );
    assert.ok(inTransitLoad);
    assert.equal(inTransitLoad.props.status, 'in_transit');

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 7: Delivery Confirmation & Completed Lifecycle State
    // ─────────────────────────────────────────────────────────────────────────
    // Complete destination stop
    await dispatchService.updateStopStatus(companyId, deliveryStopId, 'completed', true);
    const currentDelivery = inMemoryRecords.get(deliveryStopId);
    assert.equal(currentDelivery?.props.status, 'completed');

    // Transition load: in_transit -> delivered
    const deliveredLoad = await dispatchService.transitionLoadStatus(
      companyId,
      importResult.load_id,
      'delivered',
      'Unloading completed at Munich Distribution Depot; POD signed',
    );
    assert.ok(deliveredLoad);
    assert.equal(deliveredLoad.props.status, 'delivered');

    // Transition load: delivered -> completed
    const completedLoad = await dispatchService.transitionLoadStatus(
      companyId,
      importResult.load_id,
      'completed',
      'All documentation approved',
    );
    assert.ok(completedLoad);
    assert.equal(completedLoad.props.status, 'completed');

    const completedEvent = capturedOutboxEvents.find((e) => e.eventName === 'dispatch.load.completed');
    assert.ok(completedEvent, 'dispatch.load.completed durable outbox event must be emitted');
    assert.equal(completedEvent.objectId, importResult.load_id);

    // ─────────────────────────────────────────────────────────────────────────
    // STEP 8: EDI 210 Freight Details & Invoice Generation
    // ─────────────────────────────────────────────────────────────────────────
    const edi210Result = await edi210Service.generateOutbound210(companyId, importResult.load_id, {
      invoiceNumber: 'INV-2026-V10-01',
      carrierScac: 'VECT',
      fuelSurchargePercent: 10.0,
      accessorials: [
        {
          code: 'DET',
          name: 'Facility Detention Surcharge',
          amount: 90.0,
          note: 'Detention 1.5h in excess of 2h free time',
        },
      ],
    });

    assert.equal(edi210Result.success, true);
    assert.equal(edi210Result.document.b3.invoiceNumber, 'INV-2026-V10-01');
    assert.equal(edi210Result.document.b3.scac, 'VECT');
    assert.ok(edi210Result.document.b3.netAmountDue > 2450.0, 'Total must include linehaul, fuel surcharge, and detention fee');

    // Verify ANSI ASC X12 structure
    assert.ok(edi210Result.rawEdi.includes('ST*210*'), 'Must contain 210 ST segment');
    assert.ok(edi210Result.rawEdi.includes('B3*'), 'Must contain B3 invoice segment');
    assert.ok(edi210Result.rawEdi.includes('C3*EUR~'), 'Must contain currency segment C3');
    assert.ok(edi210Result.rawEdi.includes('N1*BT*'), 'Must contain Bill-To N1 segment');
    assert.ok(edi210Result.rawEdi.includes('L1*1*2450.00*FR*2450.00'), 'Must contain linehaul freight');
    assert.ok(edi210Result.rawEdi.includes('Linehaul Base Freight'), 'Must contain linehaul freight description');
    assert.ok(edi210Result.rawEdi.includes('FSC'), 'Must contain Fuel Surcharge code');
    assert.ok(edi210Result.rawEdi.includes('DET'), 'Must contain Detention fee code');
    assert.ok(edi210Result.rawEdi.includes('L3*'), 'Must contain total L3 summary segment');
    assert.ok(edi210Result.rawEdi.includes('SE*'), 'Must contain SE trailer segment');

    // Verify round-trip validation
    const validation = await edi210Service.validate210(edi210Result.rawEdi);
    assert.equal(validation.valid, true, 'Generated EDI 210 must pass full syntax and envelope validation');
    assert.equal(validation.errors.length, 0);
  });
});
