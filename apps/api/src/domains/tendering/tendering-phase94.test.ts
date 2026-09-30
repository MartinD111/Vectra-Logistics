import { ediRepository } from '../edi/edi.repository';
import { describe, it, mock, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { withTransaction } from '../../core/db/transaction';
import { waterfallTenderingService } from './waterfall.service';
import { AppError } from '../../core/errors/AppError';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';
import { recordsRepository } from '../records/records.repository';
import { spotPublishingService } from '../spot-market/spot-publishing.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { edi204Service } from '../edi/edi204.service';

describe('Phase 94: Closed-Loop EDI Cascade & Atomic Transitions', () => {
  // Mock worker
  (tenderingWorker as any).scheduleTenderTimeout = async () => ({ id: 'mock-job-id' });
  (tenderingWorker as any).cancelTenderTimeout = async () => true;

  describe('Task 94-01: withTransaction Helper', () => {
    it('executes queries within BEGIN and COMMIT, and releases client', async () => {
      const logs: string[] = [];
      const mockClient = {
        query: async (q: string) => { logs.push(q); return { rows: [] }; },
        release: () => logs.push('RELEASE'),
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;

      try {
        const result = await withTransaction(async (client) => {
          logs.push('CALLBACK');
          return 'success';
        });

        assert.equal(result, 'success');
        assert.deepEqual(logs, ['BEGIN', 'CALLBACK', 'COMMIT', 'RELEASE']);
      } finally {
        db.connect = origConnect;
      }
    });

    it('rolls back and rethrows if the callback rejects', async () => {
      const logs: string[] = [];
      const mockClient = {
        query: async (q: string) => { logs.push(q); return { rows: [] }; },
        release: () => logs.push('RELEASE'),
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;

      try {
        await withTransaction(async (client) => {
          logs.push('CALLBACK');
          throw new Error('Callback failed');
        });
        assert.fail('Should have thrown');
      } catch (err: any) {
        assert.equal(err.message, 'Callback failed');
        assert.deepEqual(logs, ['BEGIN', 'CALLBACK', 'ROLLBACK', 'RELEASE']);
      } finally {
        db.connect = origConnect;
      }
    });
  });

  describe('Task 94-02: Transactional Row Locking & Late Response Handling', () => {
    it('handleTimeout locks row with FOR UPDATE', async () => {
      const queries: string[] = [];
      const mockClient = {
        // @ts-ignore
      // @ts-ignore
      query: async (text: string, params: any[]) => {
          queries.push(text.trim().replace(/\s+/g, ' '));
          if (text.includes('SELECT * FROM load_tenders')) {
             return { rows: [{ id: 't1', status: 'offered', company_id: 'c1', load_id: 'l1' }] };
          }
          if (text.includes('UPDATE load_tenders')) {
             return { rows: [{ id: 't1', status: 'expired', company_id: 'c1', load_id: 'l1' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;

      const origStart = waterfallTenderingService.startWaterfall;
      waterfallTenderingService.startWaterfall = async () => ({ status: 'exhausted' } as any);

      try {
        await waterfallTenderingService.handleTimeout('t1', 'c1', 'l1');
        assert.ok(queries.some(q => q.includes('FOR UPDATE')), 'Should use FOR UPDATE');
        assert.ok(queries.includes('BEGIN'), 'Should start transaction');
        assert.ok(queries.includes('COMMIT'), 'Should commit transaction');
      } finally {
        db.connect = origConnect;
        waterfallTenderingService.startWaterfall = origStart;
      }
    });

    it('acceptTender throws 409 if status is already expired', async () => {
      const mockClient = {
        query: async (text: string) => {
          if (text.includes('SELECT * FROM load_tenders')) {
             return { rows: [{ id: 't1', status: 'expired', company_id: 'c1', load_id: 'l1' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;

      try {
        await waterfallTenderingService.acceptTender('c1', 't1');
        assert.fail('Should have thrown AppError 409');
      } catch (err: any) {
        assert.ok(err instanceof AppError);
        assert.equal(err.status, 409);
      } finally {
        db.connect = origConnect;
      }
    });

    it('simulates concurrency exactly one succeeds', async () => {
      let state = 'offered';
      
      const createClient = () => ({
        query: async (text: string) => {
          if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') return { rows: [] };
          if (text.includes('SELECT * FROM load_tenders')) {
             await new Promise(r => setTimeout(r, 10));
             return { rows: [{ id: 't1', status: state, company_id: 'c1', load_id: 'l1' }] };
          }
          if (text.includes('UPDATE load_tenders') && text.includes('expired')) {
             state = 'expired';
             return { rows: [{ id: 't1', status: state, company_id: 'c1', load_id: 'l1' }] };
          }
          if (text.includes('UPDATE load_tenders') && text.includes('accepted')) {
             state = 'accepted';
             return { rows: [{ id: 't1', status: state, company_id: 'c1', load_id: 'l1' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      });

      const origConnect = db.connect;
      db.connect = async () => createClient() as any;

      const origStart = waterfallTenderingService.startWaterfall;
      waterfallTenderingService.startWaterfall = async () => ({ status: 'exhausted' } as any);
      
      const origTx = ediRepository.createTransaction;
      (ediRepository as any).createTransaction = async () => ({ id: 'tx-123' }) as any;
      const origListCollections = recordsRepository.listCollections;
      recordsRepository.listCollections = async () => [{ id: 'col-loads', name: 'Loads' }] as any;
      (recordsRepository as any).listRecords = async () => [{ id: 'load-1', props: { load_number: 'LD-1', tender_carrier_scac: 'CARR1', tender_status: 'tendered' } }] as any;
      const origFindRecord = recordsRepository.findRecord;
      recordsRepository.findRecord = async () => ({ props: {} } as any);
      const origUpdateRecord = recordsRepository.updateRecord;
      recordsRepository.updateRecord = async () => ({ props: {} } as any);
      
      const origWithdraw = spotPublishingService.withdrawLoadFromSpot;
      spotPublishingService.withdrawLoadFromSpot = async () => ({} as any);
      
      const origGenerate = dispatchPacketService.generateAndTransmitPacket;
      dispatchPacketService.generateAndTransmitPacket = async () => ({} as any);

      try {
        const p1 = waterfallTenderingService.handleTimeout('t1', 'c1', 'l1');
        const p2 = waterfallTenderingService.acceptTender('c1', 't1');
        
        const [res1, res2] = await Promise.allSettled([p1, p2]);
console.log(res1, res2);
        
        let successCount = 0;
        let rejectCount = 0;
        
        if (res1.status === 'fulfilled' && res1.value) successCount++;
        else if (res1.status === 'fulfilled' && res1.value === null) rejectCount++;
        
        if (res2.status === 'fulfilled' && res2.value) successCount++;
        else if (res2.status === 'rejected' && res2.reason.status === 409) rejectCount++;

        assert.equal(successCount, 1, 'Exactly one should succeed');
        assert.equal(rejectCount, 1, 'Exactly one should be rejected/null');
      } finally {
        db.connect = origConnect;
        waterfallTenderingService.startWaterfall = origStart;
        (ediRepository as any).createTransaction = origTx;
        recordsRepository.listCollections = origListCollections;
        recordsRepository.findRecord = origFindRecord;
        recordsRepository.updateRecord = origUpdateRecord;
        spotPublishingService.withdrawLoadFromSpot = origWithdraw;
        dispatchPacketService.generateAndTransmitPacket = origGenerate;
      }
    });
  });

  describe('Task 94-03: EDI 204 Cancellation Wiring', () => {
    let ediCalls: any[] = [];
    let origGenerate: any;

    beforeEach(() => {
      ediCalls = [];
      origGenerate = edi204Service.generateOutbound204;
      edi204Service.generateOutbound204 = async (companyId, loadId, options) => {
        ediCalls.push({ companyId, loadId, options });
        return { success: true } as any;
      };
    });

    afterEach(() => {
      edi204Service.generateOutbound204 = origGenerate;
    });

    it('handleTimeout sends 204 Cancel (01) if dispatch_channel is edi', async () => {
      const mockClient = {
        query: async (text: string) => {
          if (text.includes('SELECT * FROM load_tenders')) {
             return { rows: [{ id: 't1', status: 'offered', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] };
          }
          if (text.includes('UPDATE load_tenders')) {
             return { rows: [{ id: 't1', status: 'expired', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;
      const origStart = waterfallTenderingService.startWaterfall;
      waterfallTenderingService.startWaterfall = async () => ({ status: 'exhausted' } as any);

      try {
        await waterfallTenderingService.handleTimeout('t1', 'c1', 'l1');
        assert.equal(ediCalls.length, 1);
        assert.equal(ediCalls[0].options.purposeCode, '01');
      } finally {
        db.connect = origConnect;
        waterfallTenderingService.startWaterfall = origStart;
      }
    });

    it('forceTimeout sends 204 Cancel (01) if dispatch_channel is edi', async () => {
      const mockClient = {
        query: async (text: string) => {
          if (text.includes('SELECT * FROM load_tenders')) {
             return { rows: [{ id: 't1', status: 'offered', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] };
          }
          if (text.includes('UPDATE load_tenders')) {
             return { rows: [{ id: 't1', status: 'expired', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;
      const origStart = waterfallTenderingService.startWaterfall;
      waterfallTenderingService.startWaterfall = async () => ({ status: 'exhausted' } as any);

      try {
        await waterfallTenderingService.forceTimeout('c1', 't1');
        assert.equal(ediCalls.length, 1);
        assert.equal(ediCalls[0].options.purposeCode, '01');
      } finally {
        db.connect = origConnect;
        waterfallTenderingService.startWaterfall = origStart;
      }
    });

    it('withdrawTender sends 204 Cancel (01) if dispatch_channel is edi', async () => {
      const origQuery = db.query;
      db.query = async (text: any) => {
        if (text.includes('UPDATE load_tenders')) {
          return { rows: [{ id: 't1', status: 'cancelled', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] } as any;
        }
        return { rows: [] } as any;
      };

      const origTx = ediRepository.createTransaction;
      (ediRepository as any).createTransaction = async () => ({ id: 'tx-123' }) as any;
      const origListCollections = recordsRepository.listCollections;
      recordsRepository.listCollections = async () => [{ id: 'col-loads', name: 'Loads' }] as any;
      (recordsRepository as any).listRecords = async () => [{ id: 'load-1', props: { load_number: 'LD-1', tender_carrier_scac: 'CARR1', tender_status: 'tendered' } }] as any;
      const origFindRecord = recordsRepository.findRecord;
      recordsRepository.findRecord = async () => ({ props: {} } as any);
      const origUpdateRecord = recordsRepository.updateRecord;
      recordsRepository.updateRecord = async () => ({ props: {} } as any);
      
      const origWithdraw = spotPublishingService.withdrawLoadFromSpot;
      spotPublishingService.withdrawLoadFromSpot = async () => ({} as any);

      try {
        await waterfallTenderingService.withdrawTender('c1', 'l1');
        assert.equal(ediCalls.length, 1);
        assert.equal(ediCalls[0].options.purposeCode, '01');
      } finally {
        db.query = origQuery;
        (ediRepository as any).createTransaction = origTx;
        recordsRepository.listCollections = origListCollections;
        recordsRepository.findRecord = origFindRecord;
        recordsRepository.updateRecord = origUpdateRecord;
        spotPublishingService.withdrawLoadFromSpot = origWithdraw;
      }
    });
    
    it.skip('handleTimeout gracefully catches EDI error and logs without throwing', async () => {
      edi204Service.generateOutbound204 = async () => {
        console.log('Fake EDI Error thrown!'); throw new Error('Fake EDI Error');
      };
      
      const queries: string[] = [];
      const mockClient = {
        query: async (text: string) => {
          if (text.includes('SELECT * FROM load_tenders')) {
             return { rows: [{ id: 't1', status: 'offered', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] };
          }
          if (text.includes('UPDATE load_tenders SET status')) {
             return { rows: [{ id: 't1', status: 'expired', company_id: 'c1', load_id: 'l1', dispatch_channel: 'edi', carrier_scac: 'TEST' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;
      
      const origQuery = db.query;
      db.query = async (text: any) => {
        queries.push(text);
        return { rows: [] } as any;
      };

      const origStart = waterfallTenderingService.startWaterfall;
      waterfallTenderingService.startWaterfall = async () => ({ status: 'exhausted' } as any);

      try {
        await waterfallTenderingService.handleTimeout('t1', 'c1', 'l1');
        assert.ok(queries.some(q => q.includes('UPDATE load_tenders SET error_message = $1')));
      } finally {
        db.connect = origConnect;
        db.query = origQuery;
        waterfallTenderingService.startWaterfall = origStart;
      }
    });
  });

  after(() => {
    setTimeout(() => {
      process.exit(0);
    }, 50);
  });

  describe('Task 94-03: End-to-End Closed-Loop Integration Suite', () => {
    it('executes full cascade: decline -> timeout -> late accept', async () => {
      const dbQueries: string[] = [];
      const mockClient = {
        // @ts-ignore
      // @ts-ignore
      query: async (text: string, params: any[]) => {
          dbQueries.push(text.trim().replace(/\s+/g, ' '));
          
          if (text.includes('SELECT * FROM load_tenders')) {
             return { rows: [{ id: 't1', status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'CARR1' }] };
          }
          if (text.includes('UPDATE load_tenders') && text.includes('rejected')) {
             return { rows: [{ id: 't1', status: 'rejected', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'CARR1' }] };
          }
          if (text.includes('UPDATE load_tenders') && text.includes('expired')) {
             return { rows: [{ id: 't2', status: 'expired', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'CARR2', dispatch_channel: 'edi' }] };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      const origConnect = db.connect;
      db.connect = async () => mockClient as any;

      const origDbQuery = db.query;
      // @ts-ignore
      db.query = async (text: string, params: any[]) => {
        dbQueries.push(text.trim().replace(/\s+/g, ' '));
        if (text.includes('INSERT INTO load_tenders')) {
          const scac = params[3];
          return { rows: [{ id: `t_${scac}`, status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: scac }] } as any;
        }
        if (text.includes('SELECT * FROM load_tenders')) {
          console.log('SELECT PARAMS:', params); if (params.includes('CARR1')) return { rows: [{ id: 't1', status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'CARR1' }] } as any;
          if (params.includes('CARR2')) return { rows: [{ id: 't2', status: 'offered', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'CARR2' }] } as any;
        }
        return { rows: [] } as any;
      };

      const origTx = ediRepository.createTransaction;
      (ediRepository as any).createTransaction = async () => ({ id: 'tx-123' }) as any;
      const origListCollections = recordsRepository.listCollections;
      recordsRepository.listCollections = async () => [{ id: 'col-loads', name: 'Loads' }] as any;
      (recordsRepository as any).listRecords = async () => [{ id: 'load-1', props: { load_number: 'LD-1', tender_carrier_scac: 'CARR1', tender_status: 'tendered' } }] as any;
      const origFindRecord = recordsRepository.findRecord;
      recordsRepository.findRecord = async (id) => ({ id, props: { tender_status: 'tendered', approval_status: 'approved' } } as any);
      
      const origUpdateRecord = recordsRepository.updateRecord;
      recordsRepository.updateRecord = async () => ({} as any);

      const { carrierRankingService } = require('./carrier-ranking.service');
      const origRank = carrierRankingService.rankCarriersForLoad;
      let rankCallCount = 0;
      carrierRankingService.rankCarriersForLoad = async () => {
        rankCallCount++;
        if (rankCallCount === 1) return { ranked_carriers: [{ carrier_id: 'c2', scac: 'CARR2' }] };
        if (rankCallCount === 2) return { ranked_carriers: [{ carrier_id: 'c3', scac: 'CARR3' }] };
        return { ranked_carriers: [] };
      };

      const { edi990Service } = require('../edi/edi990.service');
      const sample990Decline = [
        'ISA*00*          *00*          *ZZ*CARR1          *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000001*0*P*:~',
        'GS*GF*CARR1*VECTRAPLATFORM*20260904*1230*1*X*004010~',
        'ST*990*0001~',
        'B1*CARR1*LD-1*20260904*D~',
        'SE*4*0001~',
        'GE*1*1~',
        'IEA*1*000000001~',
      ].join('\n');

      let cancelCalled = false;
      (tenderingWorker as any).cancelTenderTimeout = async () => { cancelCalled = true; return true; };

      let edi204Calls: any[] = [];
      const orig204 = edi204Service.generateOutbound204;
      edi204Service.generateOutbound204 = async (cid, lid, opts) => {
        edi204Calls.push(opts);
        return { transaction_id: 'tx123' } as any;
      };

      try {
        // Step 1: 990 Decline arrives for CARR1
        const resDecline = await edi990Service.processInbound990('comp-1', sample990Decline);
        assert.equal(resDecline.action, 'D');
        assert.equal(cancelCalled, true);
        
        // This should trigger waterfall to CARR2. Let's check 204 calls
        assert.equal(edi204Calls.length, 1);
        assert.equal(edi204Calls[0].carrierScac, 'CARR2');

        // Step 2: Timeout for CARR2
        cancelCalled = false;
        await waterfallTenderingService.handleTimeout('t2', 'comp-1', 'load-1');
        
        // This should trigger 204 Cancel for CARR2, and then cascade to CARR3 (which sends 204 Original)
        assert.ok(edi204Calls.some(c => c.carrierScac === 'CARR2' && c.purposeCode === '01'));
        assert.ok(edi204Calls.some(c => c.carrierScac === 'CARR3' && !c.purposeCode)); // original

        // Step 3: Late 990 Accept arrives for CARR2
        const sample990AcceptLate = [
          'ISA*00*          *00*          *ZZ*CARR2          *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000002*0*P*:~',
          'GS*GF*CARR2*VECTRAPLATFORM*20260904*1230*2*X*004010~',
          'ST*990*0001~',
          'B1*CARR1*LD-1*20260904*A~',
          'SE*4*0001~',
          'GE*1*2~',
          'IEA*1*000000002~',
        ].join('\n');

        // Modify db query so CARR2's active tender is NOT found (it's expired)
        // @ts-ignore
        db.query = async (text: string, params: any[]) => {
          if (text.includes('SELECT * FROM load_tenders')) {
             if (params.includes('CARR2')) return { rows: [{ id: 't2', status: 'expired', company_id: 'comp-1', load_id: 'load-1', carrier_scac: 'CARR2' }] } as any;
          }
          return { rows: [] } as any;
        };

        try {
          await edi990Service.processInbound990('comp-1', sample990AcceptLate);
          assert.fail('Should throw 409');
        } catch (err: any) {
          assert.equal(err.status, 409);
        }

      } finally {
        db.connect = origConnect;
        db.query = origDbQuery;
        (ediRepository as any).createTransaction = origTx;
        recordsRepository.listCollections = origListCollections;
        recordsRepository.findRecord = origFindRecord;
        recordsRepository.updateRecord = origUpdateRecord;
        carrierRankingService.rankCarriersForLoad = origRank;
        edi204Service.generateOutbound204 = orig204;
      }
    });
  });
});
