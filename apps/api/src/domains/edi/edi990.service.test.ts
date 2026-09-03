import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { edi990Service } from './edi990.service';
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

describe('Edi990Service', () => {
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

  describe('processInbound990', () => {
    it('processes carrier acceptance and updates load tender state and advances draft to assigned', async () => {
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

      const result = await edi990Service.processInbound990('comp-1', sample990Accept);

      assert.equal(result.success, true);
      assert.equal(result.action, 'A');
      assert.equal(result.tender_status, 'accepted');
      assert.equal(result.carrier_scac, 'VECT');
      assert.equal(result.lifecycle_status, 'assigned');

      // Verify updated record props
      assert.equal(updatedProps.tender_status, 'accepted');
      assert.equal(updatedProps.status, 'assigned');
      assert.equal(updatedProps.tender_carrier_scac, 'VECT');
      assert.ok(updatedProps.tender_response_at);
    });

    it('processes carrier decline and captures rejection reason without advancing status', async () => {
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

      const result = await edi990Service.processInbound990('comp-1', sample990Decline);

      assert.equal(result.success, true);
      assert.equal(result.action, 'D');
      assert.equal(result.tender_status, 'declined');
      assert.equal(result.lifecycle_status, 'draft');
      assert.ok(result.remarks.includes('No available trucks'));

      // Verify updated record props
      assert.equal(updatedProps.tender_status, 'declined');
      assert.equal(updatedProps.status, 'draft');
      assert.ok(String(updatedProps.tender_rejection_reason).includes('No available trucks'));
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
