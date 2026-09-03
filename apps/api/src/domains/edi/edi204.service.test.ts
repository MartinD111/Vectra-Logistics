import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { edi204Service } from './edi204.service';
import { recordsRepository } from '../records/records.repository';
import { ediRepository } from './edi.repository';
import type { CollectionRecordRow, DataCollectionRow } from '../records/records.types';
import type { EdiTransactionRow } from './edi.types';

function createMockRecord(id: string, collectionId: string, props: Record<string, unknown> = {}): CollectionRecordRow {
  return {
    id,
    company_id: 'comp-1',
    collection_id: collectionId,
    parent_record_id: null,
    props,
    body: { version: 1, blocks: [] },
    sort_order: 0,
    created_by: 'user-1',
    created_at: new Date(),
    updated_at: new Date(),
  };
}

describe('Edi204Service', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const sample204 = [
    'ISA*00*          *00*          *ZZ*VECTRAPLATFORM *ZZ*CARRIER123     *260904*1200*U*00401*000000001*0*P*:~',
    'GS*SM*VECTRAPLATFORM*CARRIER123*20260904*1200*1*X*004010~',
    'ST*204*0001~',
    'B2**VECT**LD-1049**PP~',
    'B2A*00*LT~',
    'L11*PO-9912*PO~',
    'G62*10*20260904*I*0800~',
    'N1*SH*Acme European Shipper*93*SH-01~',
    'N3*Port Terminal 1~',
    'N4*Koper**6000*SVN~',
    'S5*1*LD*24000*K*33*PL~',
    'G62*10*20260904*U*0900~',
    'N1*SF*Koper Warehouse 4~',
    'N3*Vojkovo Nabrezje 38~',
    'N4*Koper**6000*SVN~',
    'OID*ORD-1001**24000*K*33*PL~',
    'S5*2*UL*24000*K*33*PL~',
    'G62*68*20260905*U*1400~',
    'N1*ST*Munich Logistics Depot~',
    'N3*Industriestrasse 12~',
    'N4*Munich*BY*80331*DEU~',
    'L3*24000*G***2850.00~',
    'SE*20*0001~',
    'GE*1*1~',
    'IEA*1*000000001~',
  ].join('\n');

  describe('generateOutbound204', () => {
    it('generates compliant ANSI X12 204 document from load specifications', async () => {
      const load = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        carrier: 'carr-1',
        stops: ['stop-1', 'stop-2'],
        shipments: ['ship-1'],
        agreed_rate: 2850.0,
      });

      const carrier = createMockRecord('carr-1', 'col-carriers', {
        name: 'Vectra Fleet Express',
        scac: 'VECT',
      });

      const stop1 = createMockRecord('stop-1', 'col-stops', {
        sequence_index: 1,
        stop_type: 'pickup',
        location_name: 'Koper Port Terminal',
        address: 'Vojkovo 10, Koper',
        eta: '2026-09-04 08:00',
        weight: 24000,
      });

      const stop2 = createMockRecord('stop-2', 'col-stops', {
        sequence_index: 2,
        stop_type: 'delivery',
        location_name: 'Munich Central Hub',
        address: 'Industriestrasse 12, Munich',
        eta: '2026-09-05 14:00',
        weight: 24000,
      });

      const shipment1 = createMockRecord('ship-1', 'col-shipments', {
        reference: 'PO-9912',
        weight: 24000,
      });

      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'load-1') return load;
        if (id === 'carr-1') return carrier;
        if (id === 'stop-1') return stop1;
        if (id === 'stop-2') return stop2;
        if (id === 'ship-1') return shipment1;
        return null;
      });

      let loadUpdatedWithProps: Record<string, unknown> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        loadUpdatedWithProps = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-101',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi204Service.generateOutbound204('comp-1', 'load-1', {
        carrierScac: 'VECT',
      });

      assert.equal(result.success, true);
      assert.equal(result.carrier_scac, 'VECT');
      assert.equal(result.load_number, 'LD-1049');
      assert.ok(result.raw_edi.includes('ST*204*'));
      assert.ok(result.raw_edi.includes('B2**VECT**LD-1049**PP~'));
      assert.ok(result.raw_edi.includes('S5*1*LD*24000*K*33*PL~'));
      assert.ok(result.raw_edi.includes('S5*2*UL*24000*K*33*PL~'));
      assert.ok(result.raw_edi.includes('L3*24000*G***2850~'));

      // Check load record props updated
      assert.equal(loadUpdatedWithProps.tender_status, 'tendered');
      assert.equal(loadUpdatedWithProps.tender_carrier_scac, 'VECT');
    });
  });

  describe('parseAndImport204', () => {
    it('parses inbound EDI 204 and translates into Load, Stops, and Shipment records', async () => {
      const mockCollections: DataCollectionRow[] = [
        { id: 'col-loads', company_id: 'comp-1', name: 'Loads', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
        { id: 'col-stops', company_id: 'comp-1', name: 'Stops', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
        { id: 'col-shipments', company_id: 'comp-1', name: 'Shipments', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);

      const createdRecords: { collectionId: string; props: Record<string, unknown> }[] = [];
      let nextRecordId = 1;
      mock.method(recordsRepository, 'createRecord', async (companyId: string, d: any) => {
        const id = `rec-${nextRecordId++}`;
        createdRecords.push({ collectionId: d.collectionId, props: d.props });
        return createMockRecord(id, d.collectionId, d.props);
      });

      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-202',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi204Service.parseAndImport204('comp-1', sample204);

      assert.equal(result.success, true);
      assert.equal(result.load_number, 'LD-1049');
      assert.equal(result.carrier_scac, 'VECT');
      assert.equal(result.stop_ids.length, 2);

      // Verify records created: 1 load, 2 stops, 1 shipment
      assert.equal(createdRecords.length, 4);
      assert.equal(createdRecords[0].collectionId, 'col-loads');
      assert.equal(createdRecords[0].props.tender_status, 'tendered');
      assert.equal(createdRecords[1].collectionId, 'col-stops');
      assert.equal(createdRecords[1].props.stop_type, 'pickup');
      assert.equal(createdRecords[2].collectionId, 'col-stops');
      assert.equal(createdRecords[2].props.stop_type, 'delivery');
      assert.equal(createdRecords[3].collectionId, 'col-shipments');
    });
  });

  describe('validate204', () => {
    it('validates syntax without database changes and returns extracted summary', () => {
      const result = edi204Service.validate204(sample204);

      assert.equal(result.valid, true);
      assert.equal(result.summary?.shipment_id, 'LD-1049');
      assert.equal(result.summary?.scac, 'VECT');
      assert.equal(result.summary?.stops_count, 2);
      assert.equal(result.summary?.total_weight, 24000);
      assert.equal(result.summary?.charge, 2850.0);
    });
  });
});
