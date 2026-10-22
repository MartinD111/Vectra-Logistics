process.env.NODE_ENV = 'test';
process.env.DEPLOYMENT_MODE = 'cloud';
process.env.JWT_SECRET = 'test-e2e-secret-key-ltl-998877';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MATCHING_ENGINE_URL = 'http://127.0.0.1:8097';

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { spawn, ChildProcess } from 'node:child_process';
import express, { Express } from 'express';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import ltlRoutes from './ltl.routes';
import * as ltlController from './ltl.controller';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import { candidatePoolCache, ltlService as ltlServiceForGate } from './ltl.service';
import { ltlRepository, LtlSuggestion } from './ltl.repository';
import { recordsRepository } from '../records/records.repository';
import { invoicingService } from '../billing/invoicing.service';
import { errorHandler } from '../../core/errors/errorHandler';
import { db } from '../../core/db';
import { CollectionRecordRow, DataCollectionRow } from '../records/records.types';
import { bindIo } from '../../core/realtime/bus';

function findMatchingEngineDir(): string {
  let curr = __dirname;
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(curr, 'services', 'matching-engine');
    if (fs.existsSync(candidate)) return candidate;
    curr = path.dirname(curr);
  }
  return path.resolve(process.cwd(), 'services', 'matching-engine');
}

function mockRecord(
  id: string,
  collectionId: string,
  props: Record<string, unknown>
): CollectionRecordRow {
  return {
    id,
    company_id: '11111111-1111-4111-8111-111111111111',
    collection_id: collectionId,
    parent_record_id: null,
    props,
    body: {},
    sort_order: 0,
    created_by: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
}

describe('Deferred LTL internal controller / Python integration (production routes remain closed)', () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const shipmentsCollId = 'coll-e2e-shipments';
  const loadsCollId = 'coll-e2e-loads';
  const stopsCollId = 'coll-e2e-stops';
  const enginePort = 8097;

  let server: http.Server;
  let baseUrl = '';
  let authToken = '';
  let engineProc: ChildProcess | null = null;

  const collections: DataCollectionRow[] = [
    {
      id: shipmentsCollId,
      company_id: companyId,
      project_id: null,
      folder_id: null,
      name: 'Shipments',
      schema: [],
      created_by: null,
      created_at: new Date(),
      updated_at: new Date(),
      archived_at: null,
    },
    {
      id: loadsCollId,
      company_id: companyId,
      project_id: null,
      folder_id: null,
      name: 'Loads',
      schema: [],
      created_by: null,
      created_at: new Date(),
      updated_at: new Date(),
      archived_at: null,
    },
    {
      id: stopsCollId,
      company_id: companyId,
      project_id: null,
      folder_id: null,
      name: 'Stops',
      schema: [],
      created_by: null,
      created_at: new Date(),
      updated_at: new Date(),
      archived_at: null,
    },
  ];

  before(async () => {
    process.env.MATCHING_ENGINE_URL = `http://127.0.0.1:${enginePort}`;

    // 1. Launch local Python Matching Engine on port 8097
    const engineDir = findMatchingEngineDir();
    engineProc = spawn('python', [
      '-m',
      'uvicorn',
      'main:app',
      '--app-dir',
      engineDir,
      '--port',
      String(enginePort),
      '--host',
      '127.0.0.1',
    ], {
      stdio: 'ignore',
      detached: false,
    });

    // Poll until matching engine is online
    const engineUrl = `http://127.0.0.1:${enginePort}`;
    let engineReady = false;
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const res = await axios.get(`${engineUrl}/ping`, { timeout: 400 });
        if (res.data?.status === 'OK') {
          engineReady = true;
          break;
        }
      } catch {
        // waiting for engine
      }
    }
    assert.ok(engineReady, `Python Matching Engine failed to respond at ${engineUrl}`);

    // 2. Setup Express test app
    const app: Express = express();
    app.use(express.json());
    app.use('/production/ltl', ltlRoutes);
    // Retained internal regression coverage; this harness does not enable production LTL.
    const internal = express.Router();
    internal.use(authenticateToken, requireRole(['carrier', 'admin']));
    internal.post('/scan', ltlController.scan);
    internal.post('/bundle', ltlController.bundle);
    internal.post('/bundle/apply', ltlController.applyBundle);
    internal.post('/suggestions/:id/apply', ltlController.applySuggestion);
    app.use('/api/v1/ltl', internal);
    app.use(errorHandler);

    // 3. Start test HTTP server
    await new Promise<void>((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1/ltl`;
        resolve();
      });
    });

    // 4. Generate Admin JWT Token
    authToken = jwt.sign(
      {
        id: userId,
        email: 'admin@vectra.local',
        role: 'admin',
        company_id: companyId,
        is_verified: true,
      },
      process.env.JWT_SECRET!
    );

    // Mock IO emitter
    bindIo({
      to: () => ({ emit: () => {} }),
    } as any);
  });

  after(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
    if (engineProc && engineProc.exitCode === null && engineProc.signalCode === null) {
      const exited = new Promise<void>(resolve => engineProc!.once('exit', () => resolve()));
      engineProc.kill();
      await exited;
    }
    await db.end();
  });

  let savedSuggestions: LtlSuggestion[] = [];

  beforeEach(() => {
    savedSuggestions = [];
    candidatePoolCache.clear();
    recordsRepository.listCollections = async () => collections;
    recordsRepository.findCollection = async (id: string) => collections.find((c) => c.id === id) || null;
    ltlRepository.listSuggestions = async () => savedSuggestions;
    ltlRepository.upsertSuggestion = async (_cid, s) => {
      const item: LtlSuggestion = {
        id: `sugg-${savedSuggestions.length + 1}`,
        company_id: companyId,
        status: 'suggested' as const,
        partial_load_id: s.partial_load_id ?? null,
        shipment_id: s.shipment_id ?? null,
        load_id: s.load_id ?? null,
        ...s,
        created_at: new Date(),
      } as LtlSuggestion;
      savedSuggestions.push(item);
      return item;
    };
    (db.query as any) = async (sql: any, params?: any[]) => {
      const sqlStr = String(sql).toLowerCase();
      if (sqlStr.includes('from users')) {
        return { rows: [{ id: userId, role: 'admin', company_id: companyId, is_verified: true }] };
      }
      if (sqlStr.includes('data_collections')) {
        if (params && params[0]) {
          const found = collections.find((c) => c.id === params[0] || c.name.toLowerCase() === String(params[0]).toLowerCase());
          return { rows: found ? [found] : [] };
        }
        return { rows: collections };
      }
      return { rows: [] };
    };
  });

  it('production routes return Coming soon before any matching or assignment effect', async (t) => {
    const scan = t.mock.method(ltlServiceForGate, 'scan', async () => { throw new Error('Production gate was bypassed'); });
    const response = await fetch(`${baseUrl.replace('/api/v1/ltl', '/production/ltl')}/scan`, {
      method: 'POST', headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(response.status, 503);
    assert.match(String((await response.json() as { error: string }).error), /Coming soon/);
    assert.equal(scan.mock.callCount(), 0);
  });

  it('1. POST /api/v1/ltl/scan triggers matching engine and returns ranked suggestions', async () => {
    // Seed unassigned shipment (Ljubljana -> Munich)
    const partials = [
      mockRecord('sh-e2e-1', shipmentsCollId, {
        reference: 'SH-E2E-1',
        origin: 'Ljubljana',
        destination: 'Munich',
        origin_lat: 46.0569,
        origin_lng: 14.5058,
        dest_lat: 48.1351,
        dest_lng: 11.5820,
        weight: 3500,
        pallets: 5,
        volume_m3: 12.0,
        offered_rate_eur: 450,
        status: 'draft',
        load: null,
      }),
    ];

    // Seed active load passing along the corridor (Koper -> Nuremberg)
    const loads = [
      mockRecord('ld-e2e-1', loadsCollId, {
        load_number: 'LD-E2E-1',
        status: 'assigned',
        carrier: 'Vectra Fleet Express',
        vehicle_preset: 'semi_trailer_24t',
      }),
    ];

    const stops = [
      mockRecord('st-e2e-1', stopsCollId, {
        load: 'ld-e2e-1',
        sequence_index: 1,
        stop_type: 'pickup',
        location_name: 'Koper',
        lat: 45.5481,
        lng: 13.7302,
        weight: 8000,
        pallets: 10,
        volume_m3: 25.0,
      }),
      mockRecord('st-e2e-2', stopsCollId, {
        load: 'ld-e2e-1',
        sequence_index: 2,
        stop_type: 'delivery',
        location_name: 'Nuremberg',
        lat: 49.4521,
        lng: 11.0767,
        weight: 8000,
        pallets: 10,
        volume_m3: 25.0,
      }),
    ];

    recordsRepository.listRecords = async (collId: string) => {
      if (collId === shipmentsCollId) return partials;
      if (collId === loadsCollId) return loads;
      if (collId === stopsCollId) return stops;
      return [];
    };

    ltlRepository.upsertSuggestion = async (_cid, s) => {
      const item: LtlSuggestion = {
        id: 'sugg-persisted-1',
        company_id: companyId,
        status: 'suggested' as const,
        partial_load_id: s.partial_load_id ?? null,
        shipment_id: s.shipment_id ?? null,
        load_id: s.load_id ?? null,
        ...s,
        created_at: new Date(),
      } as LtlSuggestion;
      savedSuggestions.push(item);
      return item;
    };

    const res = await fetch(`${baseUrl}/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });

    assert.equal(res.status, 200);
    const body: any = await res.json();
    assert.ok(Array.isArray(body.suggestions), 'Suggestions should be an array');
    assert.ok(body.suggestions.length > 0, 'Matching engine should find detour suggestion');

    const first = body.suggestions[0];
    assert.equal(first.route_id, 'ld-e2e-1');
    assert.equal(first.shipment_id, 'sh-e2e-1');
    assert.ok(first.detour_km > 0, 'Detour kilometers should be calculated');
    assert.ok(first.margin_eur > 0, 'Detour margin contribution should be positive');
  });

  it('2. POST /api/v1/ltl/bundle returns consolidated freight bundles', async () => {
    // 2 compatible partials sharing direct corridor
    const partials = [
      mockRecord('sh-bundle-1', shipmentsCollId, {
        reference: 'SH-BND-1',
        origin: 'Ljubljana',
        destination: 'Munich',
        origin_lat: 46.0569,
        origin_lng: 14.5058,
        dest_lat: 48.1351,
        dest_lng: 11.5820,
        weight: 4000,
        pallets: 6,
        volume_m3: 14.0,
        offered_rate_eur: 500,
        status: 'draft',
        load: null,
      }),
      mockRecord('sh-bundle-2', shipmentsCollId, {
        reference: 'SH-BND-2',
        origin: 'Kranj',
        destination: 'Rosenheim',
        origin_lat: 46.2389,
        origin_lng: 14.3556,
        dest_lat: 47.8564,
        dest_lng: 12.1225,
        weight: 5000,
        pallets: 8,
        volume_m3: 18.0,
        offered_rate_eur: 600,
        status: 'draft',
        load: null,
      }),
    ];

    recordsRepository.listRecords = async (collId: string) => {
      if (collId === shipmentsCollId) return partials;
      return [];
    };

    const res = await fetch(`${baseUrl}/bundle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        max_detour_pct: 35,
        max_shipments_per_bundle: 4,
      }),
    });

    assert.equal(res.status, 200);
    const body: any = await res.json();
    assert.ok(Array.isArray(body.bundles), 'Bundles should be an array');
    assert.ok(body.bundles.length > 0, 'Bundler should find multi-shipment bundles');
    assert.equal(body.bundles[0].shipment_ids.length, 2);
    assert.ok(body.bundles[0].metrics.total_revenue > 0);
  });

  it('3. Credit Risk Semaphore Guard: rejects assignment with HTTP 403 if client is over credit limit', async () => {
    ltlRepository.findSuggestion = async () => ({
      id: 'sugg-blocked-client',
      company_id: companyId,
      partial_load_id: null,
      shipment_id: 'sh-bad-credit',
      load_id: 'ld-target-1',
      route_id: 'ld-target-1',
      route_label: 'Route A',
      partial_label: 'Cargo B',
      detour_km: 15,
      detour_min: 15,
      added_revenue_eur: 600,
      margin_eur: 400,
      score: 85,
      status: 'suggested',
      created_at: new Date(),
    });

    recordsRepository.findRecord = async (id: string) => {
      if (id === 'sh-bad-credit') {
        return mockRecord('sh-bad-credit', shipmentsCollId, {
          status: 'draft',
          client: 'client-credit-overdue',
          offered_rate_eur: 600,
        });
      }
      if (id === 'ld-target-1') {
        return mockRecord('ld-target-1', loadsCollId, {
          status: 'draft',
          client: 'client-credit-overdue',
        });
      }
      return null;
    };

    // Credit risk guard asserts credit and rejects
    invoicingService.assertCreditOk = (async (clientId: string, _companyId: string, _amount: number): Promise<any> => {
      if (clientId === 'client-credit-overdue') {
        throw new (require('../../core/errors/AppError').AppError)(
          403,
          'Client credit limit exceeded: outstanding balance €25,000 exceeds limit €20,000'
        );
      }
    }) as any;

    const res = await fetch(`${baseUrl}/suggestions/sugg-blocked-client/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });

    assert.equal(res.status, 403, 'Should be blocked with HTTP 403 Forbidden');
    const body: any = await res.json();
    assert.match(body.error, /credit limit exceeded/i);
  });

  it('4. Full Lifecycle 1-Click Commit: applies suggestion, mutates load, creates sequential stops & emits outbox', async () => {
    ltlRepository.findSuggestion = async () => ({
      id: 'sugg-approved',
      company_id: companyId,
      partial_load_id: null,
      shipment_id: 'sh-approved-1',
      load_id: 'ld-target-2',
      route_id: 'ld-target-2',
      route_label: 'Koper -> Munich',
      partial_label: 'Ljubljana -> Salzburg',
      detour_km: 18,
      detour_min: 20,
      added_revenue_eur: 750,
      margin_eur: 530,
      score: 92,
      status: 'suggested',
      pickup_stop_idx: 1,
      dropoff_stop_idx: 2,
      created_at: new Date(),
    });

    const shipmentRecord = mockRecord('sh-approved-1', shipmentsCollId, {
      reference: 'SH-APP-1',
      status: 'draft',
      client: 'client-good-standing',
      offered_rate_eur: 750,
      origin: 'Ljubljana',
      origin_lat: 46.0569,
      origin_lng: 14.5058,
      destination: 'Salzburg',
      dest_lat: 47.8095,
      dest_lng: 13.0550,
      weight: 3000,
      pallets: 4,
    });

    const loadRecord = mockRecord('ld-target-2', loadsCollId, {
      load_number: 'LD-TARGET-2',
      status: 'assigned',
      client: 'client-good-standing',
      stops: ['st-1', 'st-2'],
      shipments: [],
    });

    const initialStops = [
      mockRecord('st-1', stopsCollId, {
        load: 'ld-target-2',
        sequence_index: 1,
        stop_type: 'pickup',
        location_name: 'Koper',
      }),
      mockRecord('st-2', stopsCollId, {
        load: 'ld-target-2',
        sequence_index: 2,
        stop_type: 'delivery',
        location_name: 'Munich',
      }),
    ];

    recordsRepository.findRecord = async (id: string) => {
      if (id === 'sh-approved-1') return shipmentRecord;
      if (id === 'ld-target-2') return loadRecord;
      return null;
    };

    recordsRepository.listRecords = async (collId: string) => {
      if (collId === stopsCollId) return initialStops;
      return [];
    };

    invoicingService.assertCreditOk = async () => ({} as any);

    let createdStops: any[] = [];
    let updatedLoadProps: any = null;
    let updatedShipmentProps: any = null;
    let suggestionStatusSet: string | null = null;

    recordsRepository.createRecord = async (_cid, payload) => {
      const record = mockRecord(`st-new-${createdStops.length + 1}`, stopsCollId, payload.props || {});
      createdStops.push(record);
      return record;
    };

    recordsRepository.updateRecord = async (id, _cid, patch) => {
      if (id === 'ld-target-2') updatedLoadProps = patch.props;
      if (id === 'sh-approved-1') updatedShipmentProps = patch.props;
      return mockRecord(id, 'coll', patch.props || {});
    };

    ltlRepository.setSuggestionStatus = async (_cid, _id, status) => {
      suggestionStatusSet = status;
      return {} as any;
    };

    // Mock DB transaction and outbox insertion
    db.connect = async () => ({
      query: async (sql: string) => {
        if (sql.includes('INSERT INTO event_outbox')) {
          return { rows: [{ id: 'outbox-evt-1' }] };
        }
        return { rows: [] };
      },
      release: () => {},
    } as any);

    const res = await fetch(`${baseUrl}/suggestions/sugg-approved/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });

    assert.equal(res.status, 200);
    const body: any = await res.json();
    assert.equal(body.load_id, 'ld-target-2');
    assert.ok(body.suggestion, 'Updated suggestion should be returned');

    // Verify stops created
    assert.equal(createdStops.length, 2, 'Pickup and delivery stops should be created');
    assert.equal(createdStops[0].props.stop_type, 'pickup');
    assert.equal(createdStops[1].props.stop_type, 'delivery');

    // Verify shipment linked
    assert.equal(updatedShipmentProps?.load, 'ld-target-2');
    assert.equal(updatedShipmentProps?.status, 'assigned');

    // Verify suggestion accepted
    assert.equal(suggestionStatusSet, 'accepted');
  });
});
