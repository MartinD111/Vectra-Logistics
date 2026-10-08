import { after, before, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { recordsRepository } from '../records/records.repository';
import { carrierRankingService } from './carrier-ranking.service';
import { waterfallTenderingService } from './waterfall.service';
import { edi990Service } from '../edi/edi990.service';
import { edi204Service } from '../edi/edi204.service';
import { dispatchPacketService } from './dispatch-packet.service';
import { spotPublishingService } from '../spot-market/spot-publishing.service';
import * as tenderingWorker from '../../workers/tenderingTimeout.worker';

const companyAId = randomUUID();
const companyBId = randomUUID();
const companyIds = [companyAId, companyBId];
const collectionIds = new Map<string, string>();
const fixtureClientIds: string[] = [];
const fixtureInvoiceIds: string[] = [];

let rankedCarriers: Array<Record<string, unknown>> = [];
let rankingBarrier: { wait: Promise<void>; release: () => void; count: number } | null = null;
let originalRank: typeof carrierRankingService.rankCarriersForLoad;
let originalOutbound204: typeof edi204Service.generateOutbound204;
let originalDispatchPacket: typeof dispatchPacketService.generateAndTransmitPacket;
let originalSpotExhaustion: typeof spotPublishingService.handleWaterfallExhaustion;
let originalSpotWithdraw: typeof spotPublishingService.withdrawLoadFromSpot;
let scheduleTimeoutImplementation: () => Promise<unknown> = async () => ({ id: 'waterfall-safety-job' });

async function collectionId(companyId: string, name: string): Promise<string> {
  const key = `${companyId}:${name.toLowerCase()}`;
  const existing = collectionIds.get(key);
  if (existing) return existing;
  const id = randomUUID();
  collectionIds.set(key, id);
  await db.query(
    `INSERT INTO data_collections (id, company_id, name, schema, created_by)
     VALUES ($1, $2, $3, '[]'::jsonb, NULL)`,
    [id, companyId, name],
  );
  return id;
}

async function makeLoad(companyId: string, props: Record<string, unknown>): Promise<string> {
  const loadsId = await collectionId(companyId, 'Loads');
  const id = randomUUID();
  await db.query(
    `INSERT INTO collection_records (id, company_id, collection_id, props, created_by)
     VALUES ($1, $2, $3, $4::jsonb, NULL)`,
    [id, companyId, loadsId, JSON.stringify(props)],
  );
  return id;
}

async function makeCarrier(
  companyId: string,
  name: string,
  props: Record<string, unknown> = { preferred_channel: 'email', edi_enabled: false },
): Promise<string> {
  const carriersId = await collectionId(companyId, 'Carriers');
  const id = randomUUID();
  await db.query(
    `INSERT INTO collection_records (id, company_id, collection_id, props, created_by)
     VALUES ($1, $2, $3, $4::jsonb, NULL)`,
    [id, companyId, carriersId, JSON.stringify({ name, ...props })],
  );
  return id;
}

async function makeClient(companyId: string): Promise<string> {
  const id = randomUUID();
  fixtureClientIds.push(id);
  await db.query(
    `INSERT INTO clients (id, company_id, name, country, credit_limit, outstanding_balance)
     VALUES ($1, $2, 'Waterfall Safety Client', 'SI', 10000, 0)`,
    [id, companyId],
  );
  return id;
}

async function makeOverdueDisputedInvoice(companyId: string, clientId: string): Promise<string> {
  const id = randomUUID();
  fixtureInvoiceIds.push(id);
  await db.query(
    `INSERT INTO invoices
       (id, company_id, client_id, number, description, amount_net, vat_treatment,
        vat_rate, vat_amount, amount_total, status, due_at)
     VALUES ($1, $2, $3, $4, 'waterfall safety invoice', 1, 'standard', 0, 0, 1, 'disputed', '2000-01-01')`,
    [id, companyId, clientId, `WATERFALL-${id.slice(0, 8)}`],
  );
  return id;
}

async function makeTender(
  companyId: string,
  loadId: string,
  carrierId: string,
  rank: number,
  carrierScac: string | null = null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO load_tenders
       (company_id, load_id, carrier_id, carrier_scac, rank_order, status, expires_at, timeout_minutes, dispatch_channel)
     VALUES ($1, $2, $3, $4, $5, 'offered', NOW() + INTERVAL '30 minutes', 30, 'email')
     RETURNING id`,
    [companyId, loadId, carrierId, carrierScac, rank],
  );
  return rows[0].id;
}

function setRankedCarriers(carrierIds: string[], scacs: Array<string | null> = []): void {
  rankedCarriers = carrierIds.map((carrierId, index) => ({
    carrier_id: carrierId,
    carrier_name: `Carrier ${index + 1}`,
    scac: scacs[index] ?? undefined,
    rank: index + 1,
    composite_score: 90 - index,
    sub_scores: { on_time_score: 90, acceptance_score: 90, cost_score: 90 },
    disqualified: false,
  }));
}

async function raceServiceCalls<A, B>(first: () => Promise<A>, second: () => Promise<B>) {
  const originalConnect = (db as any).connect;
  const clients = new Set<unknown>();
  let releaseConnectBarrier!: () => void;
  const bothConnected = new Promise<void>((resolve) => { releaseConnectBarrier = resolve; });
  // Barrier the service-owned PoolClients before withTransaction can issue BEGIN on either one.
  (db as any).connect = async (...args: unknown[]) => {
    const client = await originalConnect.apply(db, args);
    clients.add(client);
    if (clients.size === 2) releaseConnectBarrier();
    await bothConnected;
    return client;
  };
  try {
    const [resultA, resultB] = await Promise.allSettled([first(), second()]);
    assert.ok(clients.size >= 2, `expected two distinct transaction clients, received ${clients.size}`);
    return { resultA, resultB };
  } finally {
    (db as any).connect = originalConnect;
  }
}

async function loadState(companyId: string, loadId: string): Promise<Record<string, unknown>> {
  const { rows } = await db.query<{ props: Record<string, unknown> }>(
    `SELECT r.props FROM collection_records r
     JOIN data_collections c ON c.id = r.collection_id AND c.company_id = r.company_id
     WHERE r.id = $1 AND r.company_id = $2 AND lower(c.name) = 'loads'`,
    [loadId, companyId],
  );
  assert.ok(rows[0], 'expected tenant-owned load row');
  return rows[0].props;
}

async function loadTenders(companyId: string, loadId: string): Promise<Array<Record<string, unknown>>> {
  const { rows } = await db.query(
    `SELECT id, carrier_id, carrier_scac, status, edi_990_transaction_id
     FROM load_tenders WHERE company_id = $1 AND load_id = $2 ORDER BY rank_order, id`,
    [companyId, loadId],
  );
  return rows;
}

async function loadEvents(companyId: string, loadId: string): Promise<Array<Record<string, unknown>>> {
  const { rows } = await db.query(
    `SELECT event_name, payload FROM event_outbox
     WHERE tenant_id = $1 AND object_id = $2 ORDER BY created_at, id`,
    [companyId, loadId],
  );
  return rows;
}

async function setFailure(loadId: string, operation: 'load-update' | 'outbox-insert'): Promise<void> {
  await db.query(
    `INSERT INTO waterfall_safety_failures (load_id, operation) VALUES ($1, $2)
     ON CONFLICT (load_id) DO UPDATE SET operation = EXCLUDED.operation`,
    [loadId, operation],
  );
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'Waterfall Safety Tenant A'), ($2, 'Waterfall Safety Tenant B')`,
    companyIds,
  );

  await db.query(`CREATE TABLE waterfall_safety_failures (
    load_id UUID PRIMARY KEY,
    operation TEXT NOT NULL
  )`);
  await db.query(`CREATE FUNCTION waterfall_safety_fail_record_update() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM waterfall_safety_failures WHERE load_id = NEW.id AND operation = 'load-update') THEN
        RAISE EXCEPTION 'injected waterfall load update failure';
      END IF;
      RETURN NEW;
    END;
  $$`);
  await db.query(`CREATE TRIGGER waterfall_safety_fail_record_update
    BEFORE UPDATE ON collection_records FOR EACH ROW EXECUTE FUNCTION waterfall_safety_fail_record_update()`);
  await db.query(`CREATE FUNCTION waterfall_safety_fail_outbox_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM waterfall_safety_failures WHERE load_id = NEW.object_id AND operation = 'outbox-insert') THEN
        RAISE EXCEPTION 'injected waterfall outbox insertion failure';
      END IF;
      RETURN NEW;
    END;
  $$`);
  await db.query(`CREATE TRIGGER waterfall_safety_fail_outbox_insert
    BEFORE INSERT ON event_outbox FOR EACH ROW EXECUTE FUNCTION waterfall_safety_fail_outbox_insert()`);
  await db.query(`CREATE FUNCTION waterfall_safety_delay_transitions() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('accepted', 'expired') THEN
        PERFORM pg_sleep(0.15);
      END IF;
      RETURN NEW;
    END;
  $$`);
  await db.query(`CREATE TRIGGER waterfall_safety_delay_transitions
    BEFORE UPDATE ON load_tenders FOR EACH ROW EXECUTE FUNCTION waterfall_safety_delay_transitions()`);

  originalRank = carrierRankingService.rankCarriersForLoad;
  carrierRankingService.rankCarriersForLoad = async () => {
    if (rankingBarrier) {
      rankingBarrier.count += 1;
      if (rankingBarrier.count === 2) rankingBarrier.release();
      await rankingBarrier.wait;
    }
    return { load_id: 'integration-load', exploration_triggered: false, ranked_carriers: rankedCarriers as any };
  };
  originalOutbound204 = edi204Service.generateOutbound204;
  edi204Service.generateOutbound204 = async () => ({ success: true } as any);
  originalDispatchPacket = dispatchPacketService.generateAndTransmitPacket;
  dispatchPacketService.generateAndTransmitPacket = async () => ({ success: true } as any);
  originalSpotExhaustion = spotPublishingService.handleWaterfallExhaustion;
  spotPublishingService.handleWaterfallExhaustion = async () => ({ eligible: false, status: 'unconfigured' } as any);
  originalSpotWithdraw = spotPublishingService.withdrawLoadFromSpot;
  spotPublishingService.withdrawLoadFromSpot = async () => ({ success: true, withdrawnCount: 0 });
  mock.method(tenderingWorker, 'scheduleTenderTimeout', async () => scheduleTimeoutImplementation());
  mock.method(tenderingWorker, 'cancelTenderTimeout', async () => true);
});

after(async () => {
  carrierRankingService.rankCarriersForLoad = originalRank;
  edi204Service.generateOutbound204 = originalOutbound204;
  dispatchPacketService.generateAndTransmitPacket = originalDispatchPacket;
  spotPublishingService.handleWaterfallExhaustion = originalSpotExhaustion;
  spotPublishingService.withdrawLoadFromSpot = originalSpotWithdraw;
  mock.restoreAll();

  await db.query('DROP TRIGGER IF EXISTS waterfall_safety_delay_transitions ON load_tenders');
  await db.query('DROP TRIGGER IF EXISTS waterfall_safety_fail_outbox_insert ON event_outbox');
  await db.query('DROP TRIGGER IF EXISTS waterfall_safety_fail_record_update ON collection_records');
  await db.query('DROP FUNCTION IF EXISTS waterfall_safety_delay_transitions()');
  await db.query('DROP FUNCTION IF EXISTS waterfall_safety_fail_outbox_insert()');
  await db.query('DROP FUNCTION IF EXISTS waterfall_safety_fail_record_update()');
  await db.query('DROP TABLE IF EXISTS waterfall_safety_failures');
  await db.query('DELETE FROM event_outbox WHERE tenant_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM edi_transactions WHERE company_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM load_tenders WHERE company_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM invoices WHERE id = ANY($1::uuid[])', [fixtureInvoiceIds]);
  await db.query('DELETE FROM clients WHERE id = ANY($1::uuid[])', [fixtureClientIds]);
  await db.query('DELETE FROM collection_records WHERE company_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM data_collections WHERE company_id = ANY($1::uuid[])', [companyIds]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [companyIds]);
});

test('two concurrent starts serialize on the real parent load and persist one offer/event', async () => {
  const loadId = await makeLoad(companyAId, { status: 'draft' });
  const carrier1Id = await makeCarrier(companyAId, 'Race Carrier One');
  const carrier2Id = await makeCarrier(companyAId, 'Race Carrier Two');
  setRankedCarriers([carrier1Id, carrier2Id]);
  let releaseRanking!: () => void;
  rankingBarrier = { wait: new Promise<void>((resolve) => { releaseRanking = resolve; }), release: () => releaseRanking(), count: 0 };

  const race = await raceServiceCalls(
    () => waterfallTenderingService.startWaterfall(companyAId, loadId),
    () => waterfallTenderingService.startWaterfall(companyAId, loadId),
  );
  rankingBarrier = null;

  const tenders = await loadTenders(companyAId, loadId);
  const events = await loadEvents(companyAId, loadId);
  const props = await loadState(companyAId, loadId);
  assert.equal(tenders.filter((tender) => tender.status === 'offered').length, 1);
  assert.equal(tenders[0].carrier_id, carrier1Id);
  assert.equal(events.length, 1);
  assert.equal(events[0].event_name, 'tendering.offer.created');
  assert.equal(race.resultA.status, 'fulfilled');
  assert.equal(race.resultB.status, 'fulfilled');
  if (race.resultA.status !== 'fulfilled' || race.resultB.status !== 'fulfilled') {
    throw new Error('both concurrent starts should fulfill');
  }
  assert.equal(race.resultA.value.tender?.id, race.resultB.value.tender?.id);
  assert.equal(props.active_tender_id, tenders[0].id);
  assert.equal(props.tender_status, 'tendered');
});

test('competing accepts produce one real PostgreSQL winner and one matching outbox intent', async () => {
  const clientId = await makeClient(companyAId);
  const loadId = await makeLoad(companyAId, { status: 'draft', client: clientId, agreed_rate: 100 });
  const carrier1Id = await makeCarrier(companyAId, 'Accept Carrier One');
  const carrier2Id = await makeCarrier(companyAId, 'Accept Carrier Two');
  const tender1Id = await makeTender(companyAId, loadId, carrier1Id, 1);
  const tender2Id = await makeTender(companyAId, loadId, carrier2Id, 2);

  const race = await raceServiceCalls(
    () => waterfallTenderingService.acceptTender(companyAId, tender1Id),
    () => waterfallTenderingService.acceptTender(companyAId, tender2Id),
  );
  const results: PromiseSettledResult<unknown>[] = [race.resultA, race.resultB];
  const winner = results.find((result) => result.status === 'fulfilled') as PromiseFulfilledResult<any> | undefined;
  const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult | undefined;
  assert.ok(winner, 'one acceptance should commit');
  assert.ok(rejected && rejected.reason instanceof AppError && rejected.reason.status === 409,
    'the competing acceptance should conflict');

  const tenders = await loadTenders(companyAId, loadId);
  const accepted = tenders.filter((tender) => tender.status === 'accepted');
  const offered = tenders.filter((tender) => tender.status === 'offered');
  const events = await loadEvents(companyAId, loadId);
  const props = await loadState(companyAId, loadId);
  assert.equal(accepted.length, 1);
  assert.equal(offered.length, 1);
  assert.equal(props.tender_status, 'accepted');
  assert.equal(props.carrier_id, accepted[0].carrier_id);
  assert.deepEqual(events.map((event) => event.event_name), ['tendering.offer.accepted']);
});

test('accept-versus-timeout race preserves late-accept 409 and stale timeout no-op semantics', async () => {
  const clientId = await makeClient(companyAId);
  const loadId = await makeLoad(companyAId, { status: 'draft', client: clientId, agreed_rate: 100 });
  const carrier1Id = await makeCarrier(companyAId, 'Timeout Carrier One');
  const carrier2Id = await makeCarrier(companyAId, 'Timeout Carrier Two');
  setRankedCarriers([carrier1Id, carrier2Id]);
  const tenderId = await makeTender(companyAId, loadId, carrier1Id, 1);

  const race = await raceServiceCalls(
    () => waterfallTenderingService.acceptTender(companyAId, tenderId),
    () => waterfallTenderingService.handleTimeout(tenderId, companyAId, loadId),
  );
  const results: PromiseSettledResult<unknown>[] = [race.resultA, race.resultB];
  const tender = (await loadTenders(companyAId, loadId)).find((row) => row.id === tenderId);
  assert.ok(tender);
  const eventsAfterRace = await loadEvents(companyAId, loadId);
  const props = await loadState(companyAId, loadId);
  if (tender.status === 'accepted') {
    assert.ok(results.some((result) => result.status === 'fulfilled' && (result.value as any)?.status === 'accepted'));
    assert.equal(props.tender_status, 'accepted');
    assert.equal((await loadTenders(companyAId, loadId)).filter((row) => row.status === 'offered').length, 0);
    assert.ok(eventsAfterRace.some((event) => event.event_name === 'tendering.offer.accepted'));
  } else {
    assert.equal(tender.status, 'expired');
    assert.ok(results.some((result) => result.status === 'rejected' && (result.reason as any)?.status === 409));
    assert.equal((await loadTenders(companyAId, loadId)).filter((row) => row.status === 'offered').length, 1);
    assert.ok(eventsAfterRace.some((event) => event.event_name === 'tendering.offer.expired'));
    assert.ok(eventsAfterRace.some((event) => event.event_name === 'tendering.offer.created'));
  }

  const eventCount = eventsAfterRace.length;
  assert.equal(await waterfallTenderingService.handleTimeout(tenderId, companyAId, loadId), null);
  assert.equal((await loadEvents(companyAId, loadId)).length, eventCount, 'stale timeout must not add an event');
});

test('load-update and outbox failures each roll back prior tender and load writes', async () => {
  const clientId = await makeClient(companyAId);
  const carrierId = await makeCarrier(companyAId, 'Rollback Carrier');
  const loadUpdateId = await makeLoad(companyAId, {
    status: 'draft', client: clientId, agreed_rate: 100, tender_status: 'tendered', active_tender_id: null,
  });
  const loadUpdateTenderId = await makeTender(companyAId, loadUpdateId, carrierId, 1);
  const initialLoadProps = await loadState(companyAId, loadUpdateId);
  await setFailure(loadUpdateId, 'load-update');
  await assert.rejects(waterfallTenderingService.acceptTender(companyAId, loadUpdateTenderId));
  await db.query('DELETE FROM waterfall_safety_failures WHERE load_id = $1', [loadUpdateId]);
  assert.equal((await loadTenders(companyAId, loadUpdateId))[0].status, 'offered');
  assert.deepEqual(await loadState(companyAId, loadUpdateId), initialLoadProps);
  assert.deepEqual(await loadEvents(companyAId, loadUpdateId), []);

  const outboxLoadId = await makeLoad(companyAId, {
    status: 'draft', client: clientId, agreed_rate: 100, tender_status: 'tendered', active_tender_id: null,
  });
  const outboxTenderId = await makeTender(companyAId, outboxLoadId, carrierId, 1);
  const outboxInitialProps = await loadState(companyAId, outboxLoadId);
  await setFailure(outboxLoadId, 'outbox-insert');
  await assert.rejects(waterfallTenderingService.acceptTender(companyAId, outboxTenderId));
  await db.query('DELETE FROM waterfall_safety_failures WHERE load_id = $1', [outboxLoadId]);
  assert.equal((await loadTenders(companyAId, outboxLoadId))[0].status, 'offered');
  assert.deepEqual(await loadState(companyAId, outboxLoadId), outboxInitialProps);
  assert.deepEqual(await loadEvents(companyAId, outboxLoadId), []);
});

test('overdue disputed credit blocks direct and EDI acceptance without load, tender, or event writes', async () => {
  const clientId = await makeClient(companyAId);
  const loadId = await makeLoad(companyAId, { status: 'draft', client: clientId, agreed_rate: 100, tender_status: 'tendered' });
  await makeOverdueDisputedInvoice(companyAId, clientId);
  const carrierId = await makeCarrier(companyAId, 'Credit Block Carrier');
  const tenderId = await makeTender(companyAId, loadId, carrierId, 1, 'CRDT');
  const initialProps = await loadState(companyAId, loadId);

  await assert.rejects(
    waterfallTenderingService.acceptTender(companyAId, tenderId),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 403);
      assert.equal(error.code, 'credit_overdue');
      assert.deepEqual(error.details, { overdue_count: 1 });
      return true;
    },
  );
  assert.equal((await loadTenders(companyAId, loadId))[0].status, 'offered');
  assert.deepEqual(await loadState(companyAId, loadId), initialProps);
  assert.deepEqual(await loadEvents(companyAId, loadId), []);

  const rawEdi = [
    'ISA*00*          *00*          *ZZ*CRDT           *ZZ*VECTRAPLATFORM *261008*1230*U*00401*000000101*0*P*:~',
    'GS*GF*CRDT*VECTRAPLATFORM*20261008*1230*101*X*004010~',
    'ST*990*0101~',
    `B1*CRDT*${loadId}*20261008*A~`,
    'SE*4*0101~',
    'GE*1*101~',
    'IEA*1*000000101~',
  ].join('\n');
  await assert.rejects(
    edi990Service.processInbound990(companyAId, rawEdi),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.status, 403);
      assert.equal(error.code, 'credit_overdue');
      return true;
    },
  );
  assert.equal((await loadTenders(companyAId, loadId))[0].status, 'offered');
  assert.deepEqual(await loadState(companyAId, loadId), initialProps);
  assert.deepEqual(await loadEvents(companyAId, loadId), []);
});

test('foreign tenant load/tender references cannot be transitioned or observed', async () => {
  const carrierId = await makeCarrier(companyBId, 'Foreign Carrier');
  const loadId = await makeLoad(companyBId, { status: 'draft', tender_status: 'tendered' });
  const tenderId = await makeTender(companyBId, loadId, carrierId, 1);
  const initialProps = await loadState(companyBId, loadId);
  const initialTender = (await loadTenders(companyBId, loadId))[0];

  await assert.rejects(waterfallTenderingService.acceptTender(companyAId, tenderId), { status: 409 });
  assert.equal(await waterfallTenderingService.handleTimeout(tenderId, companyAId, loadId), null);
  await assert.rejects(waterfallTenderingService.startWaterfall(companyAId, loadId), { status: 404 });
  assert.deepEqual(await loadState(companyBId, loadId), initialProps);
  assert.deepEqual((await loadTenders(companyBId, loadId))[0], initialTender);
  assert.deepEqual(await loadEvents(companyBId, loadId), []);
});

test('post-commit EDI/queue interruption leaves one durable offer and retry does not duplicate it', async () => {
  // This proves DB commit ordering and retry idempotency; external replay/recovery is Phase 105.
  const loadId = await makeLoad(companyAId, { status: 'draft' });
  const carrierId = await makeCarrier(companyAId, 'Post Commit Carrier', {
    preferred_channel: 'edi',
    edi_enabled: true,
  });
  setRankedCarriers([carrierId], ['POST']);
  let outboundCalls = 0;
  let scheduleCalls = 0;
  edi204Service.generateOutbound204 = async () => {
    outboundCalls += 1;
    const tenders = await loadTenders(companyAId, loadId);
    assert.equal(tenders.filter((row) => row.status === 'offered').length, 1,
      'the offer must be committed before outbound EDI is invoked');
    assert.equal((await loadEvents(companyAId, loadId))[0].event_name, 'tendering.offer.created');
    throw new Error('simulated process interruption before EDI delivery');
  };
  scheduleTimeoutImplementation = async () => {
    scheduleCalls += 1;
    assert.equal((await loadTenders(companyAId, loadId)).filter((row) => row.status === 'offered').length, 1,
      'the offer must be committed before timeout scheduling');
    throw new Error('simulated queue handoff interruption');
  };

  const first = await waterfallTenderingService.startWaterfall(companyAId, loadId);
  const retry = await waterfallTenderingService.startWaterfall(companyAId, loadId);
  assert.equal(first.status, 'offered');
  assert.equal(retry.status, 'offered');
  assert.equal(outboundCalls, 1, 'retry sees and returns the committed offer');
  assert.equal(scheduleCalls, 1);
  assert.equal((await loadTenders(companyAId, loadId)).length, 1);
  assert.equal((await loadEvents(companyAId, loadId)).length, 1);
});
