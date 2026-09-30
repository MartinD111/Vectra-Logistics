import { describe, it, mock, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { edi990Service } from './edi990.service';
import { recordsRepository } from '../records/records.repository';
import { ediRepository } from './edi.repository';
import { waterfallTenderingService } from '../tendering/waterfall.service';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { db } from '../../core/db';
import type { CollectionRecordRow, DataCollectionRow } from '../records/records.types';
import type { EdiTransactionRow } from './edi.types';
import { emitToRoom } from '../../core/realtime/bus';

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

describe('Edi990Service', () => {
  beforeEach(() => {
    (tenderingWorker as any).cancelTenderTimeout = async () => true;
  });

  afterEach(() => {
    mock.restoreAll();
  });

  const sample990Accept = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000002*0*P*:~',
    'GS*GF*CARRIER123*VECTRAPLATFORM*20260904*1230*2*X*004010~',
    'ST*990*0001~',
    'B1*VECT*LD-1049*20260904*A~',
    'N9*CN*CR-88219~',
    'K1*Load accepted. Equipment reserved.~',
    'SE*6*0001~',
    'GE*1*2~',
    'IEA*1*000000002~',
  ].join('\n');

  const sample990Decline = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000003*0*P*:~',
    'GS*GF*CARRIER123*VECTRAPLATFORM*20260904*1230*3*X*004010~',
    'ST*990*0001~',
    'B1*VECT*LD-1049*20260904*D~',
    'K1*Declined: No available trucks for requested pickup date.~',
    'SE*5*0001~',
    'GE*1*3~',
    'IEA*1*000000003~',
  ].join('\n');

  const sample990CounterOffer = [
    'ISA*00*          *00*          *ZZ*CARRIER123     *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000004*0*P*:~',
    'GS*GF*CARRIER123*VECTRAPLATFORM*20260904*1230*4*X*004010~',
    'ST*990*0001~',
    'B1*VECT*LD-1049*20260904*C~',
    'K1*Counter offer: rate is 1500.~',
    'SE*5*0001~',
    'GE*1*4~',
    'IEA*1*000000004~',
  ].join('\n');

  describe('processInbound990', () => {
    it('processes carrier acceptance and invokes acceptTender', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'draft',
        tender_status: 'tendered',
      });

      const mockCollections: DataCollectionRow[] = [
        { id: 'col-loads', company_id: 'comp-1', name: 'Loads', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);
      mock.method(recordsRepository, 'listRecords', async () => [mockLoad]);

      mock.method(db, 'query', async (text: string) => {
        if (text.includes('SELECT * FROM load_tenders')) {
          return { rows: [{ id: 't1', status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'VECT' }] };
        }
        return { rows: [] };
      });

      let updatedProps: Record<string, unknown> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedProps = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-301',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      let acceptTenderCalled = false;
      mock.method(waterfallTenderingService, 'acceptTender', async () => {
        acceptTenderCalled = true;
        return {};
      });

      const result = await edi990Service.processInbound990('comp-1', sample990Accept);

      assert.equal(result.success, true);
      assert.equal(result.action, 'A');
      assert.equal(result.tender_status, 'accepted');
      assert.equal(result.carrier_scac, 'VECT');
      assert.equal(result.lifecycle_status, 'assigned');
      assert.equal(acceptTenderCalled, true, 'waterfallTenderingService.acceptTender should be called');
    });

    it('processes carrier decline and invokes rejectTender', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'draft',
        tender_status: 'tendered',
      });

      const mockCollections: DataCollectionRow[] = [
        { id: 'col-loads', company_id: 'comp-1', name: 'Loads', schema: [], project_id: null, folder_id: null, created_by: null, archived_at: null, created_at: new Date(), updated_at: new Date() },
      ];

      mock.method(recordsRepository, 'listCollections', async () => mockCollections);
      mock.method(recordsRepository, 'listRecords', async () => [mockLoad]);

      mock.method(db, 'query', async (text: string) => {
        if (text.includes('SELECT * FROM load_tenders')) {
          return { rows: [{ id: 't1', status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'VECT' }] };
        }
        return { rows: [] };
      });

      let updatedProps: Record<string, unknown> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedProps = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-302',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      let rejectTenderCalled = false;
      mock.method(waterfallTenderingService, 'rejectTender', async () => {
        rejectTenderCalled = true;
        return {};
      });

      const result = await edi990Service.processInbound990('comp-1', sample990Decline);

      assert.equal(result.success, true);
      assert.equal(result.action, 'D');
      assert.equal(result.tender_status, 'declined');
      assert.equal(rejectTenderCalled, true, 'waterfallTenderingService.rejectTender should be called');
    });

    it('processes carrier counter-offer (C) and pauses waterfall, routing to manual review', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        status: 'draft',
        tender_status: 'tendered',
      });

      mock.method(recordsRepository, 'listCollections', async () => [{ id: 'col-loads', name: 'Loads' }]);
      mock.method(recordsRepository, 'listRecords', async () => [mockLoad]);
      mock.method(recordsRepository, 'findRecord', async () => mockLoad);

      const dbQueries: string[] = [];
      mock.method(db, 'query', async (text: string) => {
        dbQueries.push(text);
        if (text.includes('SELECT * FROM load_tenders')) {
          return { rows: [{ id: 't1', status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'VECT' }] };
        }
        return { rows: [] };
      });

      let updatedProps: Record<string, unknown> = {};
      mock.method(recordsRepository, 'updateRecord', async (id: string, companyId: string, patch: any) => {
        updatedProps = patch.props;
        return createMockRecord(id, 'col-loads', patch.props);
      });

      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return { id: 'tx-303', ...input, created_at: new Date(), updated_at: new Date() } as EdiTransactionRow;
      });
      
      let cancelTimeoutCalled = false;
      (tenderingWorker as any).cancelTenderTimeout = async () => {
        cancelTimeoutCalled = true;
        return true;
      };

      const result = await edi990Service.processInbound990('comp-1', sample990CounterOffer);

      assert.equal(result.success, true);
      assert.equal(result.action, 'C');
      assert.equal(result.tender_status, 'counter_offered');
      assert.equal(cancelTimeoutCalled, true, 'cancelTenderTimeout should be called');
      
      assert.equal(updatedProps.tender_status, 'counter_offered');
      assert.equal(updatedProps.approval_status, 'pending_review');
      assert.equal(updatedProps.approval_reason, 'CARRIER_COUNTER_OFFER');
      assert.ok(String(updatedProps.tender_counter_remarks).includes('Counter offer: rate is 1500.'));
      
      const updateTenderQuery = dbQueries.find(q => q.includes("SET status = 'counter_offered'"));
      assert.ok(updateTenderQuery, 'Should update load_tenders status to counter_offered');
    });
  });

  describe('generateOutbound990', () => {
    it('generates outbound ANSI X12 990 response document', async () => {
      const mockLoad = createMockRecord('load-1', 'col-loads', {
        load_number: 'LD-1049',
        tender_carrier_scac: 'VECT',
      });

      mock.method(recordsRepository, 'findRecord', async () => mockLoad);
      mock.method(ediRepository, 'createTransaction', async (input: any) => {
        return {
          id: 'tx-303',
          ...input,
          created_at: new Date(),
          updated_at: new Date(),
        } as EdiTransactionRow;
      });

      const result = await edi990Service.generateOutbound990('comp-1', {
        loadId: 'load-1',
        action: 'A',
        reason: 'Confirmed rate and equipment',
      });

      assert.equal(result.success, true);
      assert.equal(result.action, 'A');
      assert.ok(result.raw_edi.includes('ST*990*'));
      assert.ok(result.raw_edi.includes('B1*VECT*LD-1049*'));
      assert.ok(result.raw_edi.includes('*A~'));
      assert.ok(result.raw_edi.includes('K1*Confirmed rate and equipment~'));
    });
  });
});
