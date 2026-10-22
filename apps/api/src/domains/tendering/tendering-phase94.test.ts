import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { withTransaction } from '../../core/db/transaction';
import { AppError } from '../../core/errors/AppError';
import { waterfallTenderingService } from './waterfall.service';
import { carrierRankingService } from './carrier-ranking.service';
import { dispatchPacketService } from './dispatch-packet.service';
import type { LoadTender, RankCarriersResponse } from './tendering.types';
import type { CollectionRecordRow } from '../records/records.types';
import { recordsRepository } from '../records/records.repository';
import { billingRepository } from '../billing/billing.repository';
import { spotPublishingService } from '../spot-market/spot-publishing.service';
import { ediRepository } from '../edi/edi.repository';
import { edi204Service } from '../edi/edi204.service';
import { edi990Service } from '../edi/edi990.service';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';

afterEach(() => mock.restoreAll());

// Repository protocol model only; real PostgreSQL concurrency is tested separately.
function fixture() {
  const queries: string[] = [];
  const companyId = 'company-94', loadId = 'load-94';
  const record: CollectionRecordRow = {
    id: loadId, company_id: companyId, collection_id: 'loads-94', parent_record_id: null,
    props: { load_number: 'LD-1', status: 'draft', tender_status: 'tendered', approval_status: 'approved', client: 'client-94', agreed_rate: 100 },
    body: {}, sort_order: 0, created_by: null, created_at: new Date(), updated_at: new Date(),
  };
  const makeTender = (id: string, scac: string, rank = 1): LoadTender => ({
    id, company_id: companyId, load_id: loadId, carrier_id: `carrier-${rank}`, carrier_scac: scac,
    rank_order: rank, status: 'offered', offered_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 1800000).toISOString(), timeout_minutes: 30,
    dispatch_channel: 'edi', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  });
  const tenders = [makeTender('t1', 'CARR1')];
  let lockTail = Promise.resolve();
  const execute = async (sql: string, values: unknown[] = []): Promise<{ rows: unknown[] }> => {
    queries.push(sql.trim().replace(/\s+/g, ' '));
    if (sql.includes('FROM collection_records r')) return { rows: values[0] === loadId && values[1] === companyId ? [{ ...record, props: { ...record.props } }] : [] };
    if (sql.includes('SELECT company_id, load_id FROM load_tenders')) return { rows: tenders.filter(row => row.id === values[0] && row.company_id === values[1]).map(row => ({ ...row })) };
    if (sql.includes('SELECT * FROM load_tenders')) {
      return { rows: tenders.filter(row => row.company_id === values[0] && row.load_id === values[1]
        && (!sql.includes('carrier_scac = $3') || row.carrier_scac === values[2] || row.carrier_id === values[3])
        && (!sql.includes("status = 'offered'") || row.status === 'offered')).map(row => ({ ...row })) };
    }
    if (sql.includes('INSERT INTO load_tenders')) {
      const row = makeTender(`t${tenders.length + 1}`, String(values[3]), Number(values[4]));
      row.carrier_id = String(values[2]);
      tenders.push(row);
      return { rows: [{ ...row }] };
    }
    if (sql.includes('UPDATE load_tenders')) {
      const status = sql.match(/SET status = '([a-z_]+)'/)?.[1] as LoadTender['status'] | undefined;
      if (!status) return { rows: [] };
      const row = tenders.find(item => item.id === values[0] && item.company_id === values[1]);
      if (!row || row.status !== 'offered') return { rows: [] };
      row.status = status;
      return { rows: [{ ...row }] };
    }
    if (sql.includes('INSERT INTO event_outbox')) return { rows: [{ id: 'outbox-94' }] };
    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
    throw new Error(`Unhandled fixture SQL: ${sql}`);
  };
  mock.method(db, 'query', execute);
  mock.method(db, 'connect', async () => {
    let unlock: (() => void) | undefined;
    return {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.includes('FOR UPDATE OF r')) {
          const prior = lockTail;
          lockTail = new Promise<void>(resolve => { unlock = resolve; });
          await prior;
        }
        return execute(sql, values);
      },
      release: () => { queries.push('RELEASE'); unlock?.(); },
    } as unknown as PoolClient;
  });
  mock.method(recordsRepository, 'findRecord', async (id: string) => id === loadId ? record : { ...record, id, props: {} });
  mock.method(recordsRepository, 'listCollections', async () => [{ id: 'loads-94', name: 'Loads' }]);
  mock.method(recordsRepository, 'listRecords', async () => [record]);
  mock.method(recordsRepository, 'updateRecord', async (id: string, company: string, patch: Parameters<typeof recordsRepository.updateRecord>[2]) => {
    assert.equal(id, loadId);
    assert.equal(company, companyId);
    record.props = patch.props ?? record.props;
    return record;
  });
  const client = { id: 'client-94', company_id: companyId, credit_limit: 1000, outstanding_balance: 0, default_rate_eur: 100 };
  mock.method(billingRepository, 'findCreditClient', async () => client);
  mock.method(billingRepository, 'findClient', async () => client);
  mock.method(billingRepository, 'listCreditInvoices', async () => []);
  const scheduled = mock.method(tenderingWorker, 'scheduleTenderTimeout', async () => ({ id: 'job-94' }));
  const cancelled = mock.method(tenderingWorker, 'cancelTenderTimeout', async () => true);
  const sent = mock.method(edi204Service, 'generateOutbound204', async (_company: string, _load: string, _options: { carrierScac: string; purposeCode?: string }) => ({ transaction_id: 'tx-204' }));
  mock.method(ediRepository, 'createTransaction', async () => ({ id: 'tx-990' }));
  mock.method(spotPublishingService, 'withdrawLoadFromSpot', async () => ({}));
  mock.method(dispatchPacketService, 'generateAndTransmitPacket', async () => ({}));
  mock.method(carrierRankingService, 'rankCarriersForLoad', async () => ({
    load_id: loadId, exploration_triggered: false,
    ranked_carriers: [2, 3].map(rank => ({ carrier_id: `carrier-${rank}`, scac: `CARR${rank}`, rank, disqualified: false })),
  } as RankCarriersResponse));
  return { companyId, loadId, record, tenders, queries, sent, cancelled, scheduled };
}

function response990(action: 'A' | 'D'): string {
  return [
    'ISA*00*          *00*          *ZZ*CARR1          *ZZ*VECTRAPLATFORM *260904*1230*U*00401*000000001*0*P*:~',
    'GS*GF*CARR1*VECTRAPLATFORM*20260904*1230*1*X*004010~',
    'ST*990*0001~', `B1*CARR1*LD-1*20260904*${action}~`,
    'SE*4*0001~', 'GE*1*1~', 'IEA*1*000000001~',
  ].join('\n');
}

describe('Phase 94: retained closed-loop transaction contracts', { timeout: 10000 }, () => {
  it('executes BEGIN and COMMIT and releases the checked-out client', async () => {
    const f = fixture();
    assert.equal(await withTransaction(async () => 'success'), 'success');
    assert.deepEqual(f.queries, ['BEGIN', 'COMMIT', 'RELEASE']);
  });
  it('rolls back, rethrows the original error and releases the client', async () => {
    const f = fixture(), error = new Error('Callback failed');
    await assert.rejects(withTransaction(async () => { throw error; }), value => value === error);
    assert.deepEqual(f.queries, ['BEGIN', 'ROLLBACK', 'RELEASE']);
  });
  it('handleTimeout locks the load then tenders with FOR UPDATE and commits', async () => {
    const f = fixture();
    mock.method(waterfallTenderingService, 'startWaterfall', async () => ({ status: 'exhausted' }));
    await waterfallTenderingService.handleTimeout('t1', f.companyId, f.loadId);
    const loadLock = f.queries.findIndex(sql => sql.includes('FOR UPDATE OF r'));
    const tenderLock = f.queries.findIndex(sql => sql.includes('FROM load_tenders') && sql.includes('FOR UPDATE'));
    assert.ok(loadLock > f.queries.indexOf('BEGIN'));
    assert.ok(tenderLock > loadLock);
    assert.ok(f.queries.includes('COMMIT'));
    assert.equal(f.tenders[0].status, 'expired');
  });
  it('acceptTender rejects an already expired offer with 409', async () => {
    const f = fixture();
    f.tenders[0].status = 'expired';
    await assert.rejects(waterfallTenderingService.acceptTender(f.companyId, 't1'), error => error instanceof AppError && error.status === 409);
    assert.ok(f.queries.includes('ROLLBACK'));
  });
  it('a simulated shared load lock allows exactly one timeout/accept outcome', async () => {
    const f = fixture();
    mock.method(waterfallTenderingService, 'startWaterfall', async () => ({ status: 'exhausted' }));
    const outcomes = await Promise.allSettled([
      waterfallTenderingService.handleTimeout('t1', f.companyId, f.loadId),
      waterfallTenderingService.acceptTender(f.companyId, 't1'),
    ]);
    assert.equal(outcomes.filter(result => result.status === 'fulfilled' && result.value).length, 1);
    assert.equal(outcomes.filter(result => result.status === 'fulfilled' ? result.value === null : result.reason instanceof AppError && result.reason.status === 409).length, 1);
  });
  for (const operation of ['handleTimeout', 'forceTimeout', 'withdrawTender'] as const) {
    it(`${operation} sends EDI 204 cancellation for the offered EDI carrier`, async () => {
      const f = fixture();
      mock.method(waterfallTenderingService, 'startWaterfall', async () => ({ status: 'exhausted' }));
      if (operation === 'handleTimeout') await waterfallTenderingService.handleTimeout('t1', f.companyId, f.loadId);
      else if (operation === 'forceTimeout') await waterfallTenderingService.forceTimeout(f.companyId, 't1');
      else await waterfallTenderingService.withdrawTender(f.companyId, f.loadId);
      assert.equal(f.sent.mock.callCount(), 1);
      assert.deepEqual(f.sent.mock.calls[0].arguments, [f.companyId, f.loadId, { carrierScac: 'CARR1', purposeCode: '01' }]);
      if (operation === 'handleTimeout') assert.equal(f.cancelled.mock.callCount(), 0);
      else assert.deepEqual(f.cancelled.mock.calls[0].arguments, ['t1']);
    });
  }
  it('handleTimeout records failed EDI cancellation while preserving the expired transition', async () => {
    const f = fixture();
    mock.method(waterfallTenderingService, 'startWaterfall', async () => ({ status: 'exhausted' }));
    mock.method(edi204Service, 'generateOutbound204', async () => { throw new Error('Synthetic EDI failure'); });
    await waterfallTenderingService.handleTimeout('t1', f.companyId, f.loadId);
    assert.equal(f.tenders[0].status, 'expired');
    assert.ok(f.queries.some(sql => sql.includes('UPDATE load_tenders SET error_message = $1')));
  });
  it('executes decline → next carrier → timeout cancellation → next carrier and rejects a late accept', async () => {
    const f = fixture();
    const declined = await edi990Service.processInbound990(f.companyId, response990('D'));
    assert.equal(declined.action, 'D');
    assert.equal(f.tenders[0].status, 'rejected');
    assert.deepEqual(f.cancelled.mock.calls[0].arguments, ['t1']);
    assert.deepEqual(f.sent.mock.calls[0].arguments, [f.companyId, f.loadId, { carrierScac: 'CARR2' }]);
    await waterfallTenderingService.handleTimeout('t2', f.companyId, f.loadId);
    const options = f.sent.mock.calls.map(call => call.arguments[2]);
    assert.ok(options.some(value => value?.carrierScac === 'CARR2' && value.purposeCode === '01'));
    assert.ok(options.some(value => value?.carrierScac === 'CARR3' && !value.purposeCode));
    assert.equal(f.scheduled.mock.callCount(), 2);
    await assert.rejects(edi990Service.processInbound990(f.companyId, response990('A')), error => error instanceof AppError && error.status === 409);
    assert.equal(f.tenders.filter(row => row.status === 'offered').length, 1);
  });
});
