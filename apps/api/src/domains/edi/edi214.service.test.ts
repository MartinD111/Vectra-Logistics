import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { edi214Service } from './edi214.service';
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

describe('Edi214Service', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const sample214Departure = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1030*U*00401*000000010*0*P*:~',
    'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1030*10*X*004010~',
    'ST*214*0001~',
    'B10*LD-1049*SH-901*VECT~',
    'LX*1~',
    'AT7*AF*NS***20260904*1030*LT~',
    'MS1*Koper**SVN~',
    'MS2*VECT*KP-TR-882~',
    'SE*8*0001~',
    'GE*1*10~',
    'IEA*1*000000010~',
  ].join('\n');

  const sample214Delivery = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260905*1400*U*00401*000000011*0*P*:~',
    'GS*QM*CARRIER123*VECTRAPLATFORM*20260905*1400*11*X*004010~',
    'ST*214*0002~',
    'B10*LD-1049*SH-901*VECT~',
    'LX*1~',
    'AT7*D1*NS***20260905*1400*LT~',
    'MS1*Munich*BY*DEU~',
    'SE*7*0002~',
    'GE*1*11~',
    'IEA*1*000000011~',
  ].join('\n');

  const sample214Delay = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1530*U*00401*000000012*0*P*:~',
    'GS*QM*CARRIER123*VECTRAPLATFORM*20260904*1530*12*X*004010~',
    'ST*214*0003~',
    'B10*LD-1049*SH-901*VECT~',
    'LX*1~',
    'AT7*SD*TC***20260904*1530*LT~',
    'MS1*Villach**AUT~',
    'K1*Border customs delay and heavy rain~',
    'SE*8*0003~',
    'GE*1*12~',
    'IEA*1*000000012~',
  ].join('\n');

  describe('generateOutbound214', () => {
    it('generates compliant outbound 214 for a load with stops and shipments', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'dispatched',
        carrier: 'carrier-1',
        tender_carrier_scac: 'VECT',
        stops: ['stop-1', 'stop-2'],
        shipments: ['ship-1'],
        vehicle_plate: 'KP-TR-882',
      });

      const mockStop1 = createMockRecord('stop-1', 'col-stops', {
        location_name: 'Koper Terminal',
        address: 'Vojkovo Nabrezje 38, Koper, SVN',
        stop_type: 'pickup',
        sequence_index: 1,
        status: 'arrived',
      });

      const mockShipment = createMockRecord('ship-1', 'col-ships', {
        reference: 'SH-901',
        origin: 'Koper, SVN',
        destination: 'Munich, DEU',
        weight: 24000,
      });

      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'load-1') return mockLoad;
        if (id === 'stop-1') return mockStop1;
        if (id === 'ship-1') return mockShipment;
        return null;
      });

      let updatedLoadProps: any = null;
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedLoadProps = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-214-1',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi214Service.generateOutbound214('comp-1', 'load-1', {
        statusCode: 'AF',
        city: 'Koper',
        country: 'SVN',
        carrierScac: 'VECT',
      });

      assert.ok(result.rawEdi.includes('GS*QM*'));
      assert.ok(result.rawEdi.includes('ST*214*0001~'));
      assert.ok(result.rawEdi.includes('B10*LD-1049*SH-901*VECT~'));
      assert.ok(result.rawEdi.includes('AT7*AF*NS***'));
      assert.ok(result.rawEdi.includes('MS1*Koper**SVN~'));

      assert.equal(result.transaction.direction, 'outbound');
      assert.equal(result.transaction.transaction_type, '214');

      assert.equal(updatedLoadProps.last_status_code, 'AF');
      assert.equal(updatedLoadProps.last_location, 'Koper, SVN');
      assert.ok(updatedLoadProps.tracking_milestones.length > 0);
      assert.equal(updatedLoadProps.tracking_milestones[0].code, 'AF');
    });
  });

  describe('processInbound214', () => {
    it('processes departure event, marks pickup stop departed, and transitions load to in_transit', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'dispatched',
        stops: ['stop-1', 'stop-2'],
      });

      const mockStop1 = createMockRecord('stop-1', 'col-stops', {
        load: 'load-1',
        stop_type: 'pickup',
        sequence_index: 1,
        status: 'arrived',
      });

      const mockStop2 = createMockRecord('stop-2', 'col-stops', {
        load: 'load-1',
        stop_type: 'delivery',
        sequence_index: 2,
        status: 'pending',
      });

      const mockCollections: DataCollectionRow[] = [
        { id: 'col-loads', company_id: 'comp-1', name: 'Loads', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
        { id: 'col-stops', company_id: 'comp-1', name: 'Stops', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);
      mock.method(recordsRepository, 'listRecords', async (colId: string) => {
        if (colId === 'col-loads') return [mockLoad];
        if (colId === 'col-stops') return [mockStop1, mockStop2];
        return [];
      });

      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'stop-1') return mockStop1;
        if (id === 'stop-2') return mockStop2;
        return null;
      });

      const updatedRecords: Record<string, any> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedRecords[id] = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-214-2',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi214Service.processInbound214('comp-1', sample214Departure);

      assert.equal(result.loadId, 'load-1');
      assert.equal(result.updatedStatus, 'in_transit');

      // Pickup stop should be departed
      assert.equal(updatedRecords['stop-1'].status, 'departed');
      assert.ok(updatedRecords['stop-1'].departed_at);

      // Load should be in_transit
      assert.equal(updatedRecords['load-1'].status, 'in_transit');
      assert.equal(updatedRecords['load-1'].last_status_code, 'AF');
      assert.equal(updatedRecords['load-1'].tracking_milestones.length, 1);
    });

    it('processes delivery event and transitions load to delivered when all delivery stops complete', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'in_transit',
        stops: ['stop-1', 'stop-2'],
      });

      const mockStop1 = createMockRecord('stop-1', 'col-stops', {
        load: 'load-1',
        stop_type: 'pickup',
        sequence_index: 1,
        status: 'departed',
      });

      const mockStop2 = createMockRecord('stop-2', 'col-stops', {
        load: 'load-1',
        stop_type: 'delivery',
        sequence_index: 2,
        status: 'arrived',
      });

      const mockCollections: DataCollectionRow[] = [
        { id: 'col-loads', company_id: 'comp-1', name: 'Loads', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
        { id: 'col-stops', company_id: 'comp-1', name: 'Stops', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);
      mock.method(recordsRepository, 'listRecords', async (colId: string) => {
        if (colId === 'col-loads') return [mockLoad];
        if (colId === 'col-stops') return [mockStop1, mockStop2];
        return [];
      });

      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'stop-1') return mockStop1;
        if (id === 'stop-2') return mockStop2;
        return null;
      });

      const updatedRecords: Record<string, any> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedRecords[id] = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-214-3',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi214Service.processInbound214('comp-1', sample214Delivery);

      assert.equal(result.loadId, 'load-1');
      assert.equal(result.updatedStatus, 'delivered');
      assert.equal(updatedRecords['stop-2'].status, 'completed');
      assert.equal(updatedRecords['load-1'].status, 'delivered');
      assert.equal(updatedRecords['load-1'].last_status_code, 'D1');
    });

    it('processes transit delay exception and raises exception flag with reason', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'in_transit',
        stops: ['stop-1', 'stop-2'],
      });

      const mockStop1 = createMockRecord('stop-1', 'col-stops', {
        load: 'load-1',
        stop_type: 'pickup',
        status: 'departed',
      });
      const mockStop2 = createMockRecord('stop-2', 'col-stops', {
        load: 'load-1',
        stop_type: 'delivery',
        status: 'pending',
      });

      const mockCollections: DataCollectionRow[] = [
        { id: 'col-loads', company_id: 'comp-1', name: 'Loads', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);
      mock.method(recordsRepository, 'listRecords', async () => [mockLoad]);
      mock.method(recordsRepository, 'findRecord', async (id: string) => {
        if (id === 'stop-1') return mockStop1;
        if (id === 'stop-2') return mockStop2;
        return null;
      });

      const updatedRecords: Record<string, any> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedRecords[id] = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-214-4',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi214Service.processInbound214('comp-1', sample214Delay);

      assert.equal(result.exceptionFlag, true);
      assert.ok(result.exceptionReason?.includes('customs delay'));
      assert.equal(updatedRecords['load-1'].exception_flag, true);
      assert.ok(updatedRecords['load-1'].exception_reason.includes('customs delay'));
    });
  });

  describe('getLoadMilestones', () => {
    it('returns formatted milestones and exception status for a load', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'in_transit',
        exception_flag: true,
        exception_reason: 'Traffic congestion',
        last_status_code: 'SD',
        last_status_at: '2026-09-04T15:30:00Z',
        last_location: 'Villach, AUT',
        tracking_milestones: [
          {
            id: 'm-1',
            code: 'AF',
            description: 'Departed pickup',
            timestamp: '2026-09-04T10:30:00Z',
            location: 'Koper, SVN',
            exception: false,
            source: 'EDI 214 (VECT)',
          },
        ],
      });

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      const result = await edi214Service.getLoadMilestones('comp-1', 'load-1');
      assert.equal(result.loadId, 'load-1');
      assert.equal(result.loadNumber, 'LD-1049');
      assert.equal(result.exceptionFlag, true);
      assert.equal(result.exceptionReason, 'Traffic congestion');
      assert.equal(result.milestones.length, 1);
    });
  });
});
