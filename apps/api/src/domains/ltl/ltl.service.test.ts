process.env.NODE_ENV = 'test';

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCandidatePartials,
  extractCandidateRoutes,
  invalidateCandidatePool,
  onRecordMutation,
  candidatePoolCache,
  ltlService,
} from './ltl.service';
import { recordsRepository } from '../records/records.repository';
import { ltlRepository, LtlSuggestion } from './ltl.repository';
import { CollectionRecordRow, DataCollectionRow } from '../records/records.types';
import { bindIo } from '../../core/realtime/bus';

function mockRecord(
  id: string,
  collectionId: string,
  props: Record<string, unknown>
): CollectionRecordRow {
  return {
    id,
    company_id: 'c-test',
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

describe('LTL Service Integration Tests', () => {
  const companyId = 'c-test';
  const shipmentsCollId = 'coll-shipments';
  const loadsCollId = 'coll-loads';
  const stopsCollId = 'coll-stops';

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

  let capturedEmits: Array<{ room: string; event: string; payload: unknown }> = [];

  beforeEach(() => {
    capturedEmits = [];
    candidatePoolCache.clear();

    bindIo({
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => {
          capturedEmits.push({ room, event, payload });
        },
      }),
    } as any);

    recordsRepository.listCollections = async (_cid: string) => collections;
    recordsRepository.updateRecord = async (id: string, _cid: string, patch: any) =>
      mockRecord(id, 'unknown', patch.props || {});
  });

  describe('extractCandidatePartials', () => {
    it('extracts eligible draft partials and excludes assigned, force_ftl, and overweight/over-pallet shipments', async () => {
      const records: CollectionRecordRow[] = [
        // 1. Eligible partial (Ljubljana -> Munich)
        mockRecord('sh-valid-1', shipmentsCollId, {
          reference: 'SH-VALID-1',
          origin: 'Ljubljana',
          destination: 'Munich',
          origin_lat: 46.056,
          origin_lng: 14.505,
          dest_lat: 48.135,
          dest_lng: 11.582,
          weight: 4500,
          pallets: 6,
          status: 'draft',
          load: null,
          force_ftl: false,
          offered_rate_eur: 650,
        }),
        // 2. Excluded: Already assigned to a load
        mockRecord('sh-assigned', shipmentsCollId, {
          reference: 'SH-ASSIGNED',
          origin: 'Celje',
          destination: 'Graz',
          origin_lat: 46.231,
          origin_lng: 15.26,
          dest_lat: 47.07,
          dest_lng: 15.439,
          weight: 3000,
          pallets: 4,
          status: 'draft',
          load: 'ld-existing-1',
        }),
        // 3. Excluded: Marked force_ftl
        mockRecord('sh-force-ftl', shipmentsCollId, {
          reference: 'SH-FTL',
          origin: 'Koper',
          destination: 'Trieste',
          origin_lat: 45.548,
          origin_lng: 13.73,
          dest_lat: 45.649,
          dest_lng: 13.776,
          weight: 2000,
          pallets: 2,
          status: 'draft',
          load: null,
          force_ftl: true,
        }),
        // 4. Excluded: Overweight >= 20,000 kg
        mockRecord('sh-overweight', shipmentsCollId, {
          reference: 'SH-HEAVY',
          origin: 'Zagreb',
          destination: 'Vienna',
          origin_lat: 45.815,
          origin_lng: 15.981,
          dest_lat: 48.208,
          dest_lng: 16.373,
          weight: 22000,
          pallets: 22,
          status: 'draft',
          load: null,
        }),
        // 5. Excluded: Pallets > 24
        mockRecord('sh-over-pallets', shipmentsCollId, {
          reference: 'SH-PALLETS',
          origin: 'Maribor',
          destination: 'Graz',
          origin_lat: 46.554,
          origin_lng: 15.646,
          dest_lat: 47.07,
          dest_lng: 15.439,
          weight: 8000,
          pallets: 26,
          status: 'draft',
          load: null,
        }),
        // 6. Excluded: Non-draft status
        mockRecord('sh-dispatched', shipmentsCollId, {
          reference: 'SH-DISPATCHED',
          origin: 'Verona',
          destination: 'Innsbruck',
          origin_lat: 45.438,
          origin_lng: 10.992,
          dest_lat: 47.269,
          dest_lng: 11.404,
          weight: 3500,
          pallets: 5,
          status: 'dispatched',
          load: null,
        }),
      ];

      recordsRepository.listRecords = async (cid: string) => {
        if (cid === shipmentsCollId) return records;
        return [];
      };

      const candidates = await extractCandidatePartials(companyId);

      assert.equal(candidates.length, 1);
      const first = candidates[0];
      assert.equal(first.id, 'sh-valid-1');
      assert.equal(first.label, 'SH-VALID-1');
      assert.equal(first.weight_kg, 4500);
      assert.equal(first.pallets, 6);
      assert.equal(first.rate_eur, 650);
      assert.equal(first.pickup.lat, 46.056);
      assert.equal(first.dropoff.lat, 48.135);
    });

    it('resolves coordinates from gazetteer if coordinates missing in props', async () => {
      const records: CollectionRecordRow[] = [
        mockRecord('sh-unresolved-origin', shipmentsCollId, {
          reference: 'SH-LOOKUP',
          origin: 'Koper',
          destination: 'Munich',
          weight: 3000,
          pallets: 4,
          status: 'draft',
        }),
      ];

      recordsRepository.listRecords = async (cid: string) => {
        if (cid === shipmentsCollId) return records;
        return [];
      };

      const candidates = await extractCandidatePartials(companyId);
      assert.equal(candidates.length, 1);
      assert.equal(candidates[0].pickup.lat, 45.548); // Koper
      assert.equal(candidates[0].dropoff.lat, 48.135); // Munich
    });
  });

  describe('extractCandidateRoutes', () => {
    it('extracts valid routes with >= 2 stops and bottleneck spare capacity', async () => {
      const loads: CollectionRecordRow[] = [
        mockRecord('ld-valid', loadsCollId, {
          load_number: 'LD-1001',
          status: 'draft',
          vehicle_preset: 'semi_trailer_24t', // 24t / 33pal / 90m3
          stops: ['st-1', 'st-2'],
        }),
      ];

      const stops: CollectionRecordRow[] = [
        mockRecord('st-1', stopsCollId, {
          load: 'ld-valid',
          sequence_index: 1,
          stop_type: 'pickup',
          location_name: 'Koper',
          lat: 45.548,
          lng: 13.73,
          weight: 8000,
          pallets: 10,
        }),
        mockRecord('st-2', stopsCollId, {
          load: 'ld-valid',
          sequence_index: 2,
          stop_type: 'delivery',
          location_name: 'Munich',
          lat: 48.135,
          lng: 11.582,
          weight: 8000,
          pallets: 10,
        }),
      ];

      recordsRepository.listRecords = async (cid: string) => {
        if (cid === loadsCollId) return loads;
        if (cid === stopsCollId) return stops;
        return [];
      };

      const routes = await extractCandidateRoutes(companyId);
      assert.equal(routes.length, 1);
      const r = routes[0];
      assert.equal(r.id, 'ld-valid');
      assert.equal(r.label, 'LD-1001');
      assert.equal(r.origin.lat, 45.548);
      assert.equal(r.destination.lat, 48.135);
      // 24,000 - 8,000 = 16,000 kg spare
      assert.equal(r.spare_kg, 16000);
      // 33 - 10 = 23 pallets spare
      assert.equal(r.spare_pallets, 23);
    });

    it('excludes loads with < 2 stops or overloaded legs', async () => {
      const loads: CollectionRecordRow[] = [
        // Only 1 stop
        mockRecord('ld-one-stop', loadsCollId, {
          load_number: 'LD-SOLO',
          status: 'draft',
          stops: ['st-solo'],
        }),
        // Overloaded leg (> 24,000 kg)
        mockRecord('ld-overload', loadsCollId, {
          load_number: 'LD-HEAVY',
          status: 'draft',
          stops: ['st-ov-1', 'st-ov-2'],
        }),
      ];

      const stops: CollectionRecordRow[] = [
        mockRecord('st-solo', stopsCollId, {
          load: 'ld-one-stop',
          sequence_index: 1,
          lat: 46.056,
          lng: 14.505,
        }),
        mockRecord('st-ov-1', stopsCollId, {
          load: 'ld-overload',
          sequence_index: 1,
          stop_type: 'pickup',
          weight: 25000, // exceeds 24,000 kg
          lat: 46.056,
          lng: 14.505,
        }),
        mockRecord('st-ov-2', stopsCollId, {
          load: 'ld-overload',
          sequence_index: 2,
          stop_type: 'delivery',
          weight: 25000,
          lat: 48.135,
          lng: 11.582,
        }),
      ];

      recordsRepository.listRecords = async (cid: string) => {
        if (cid === loadsCollId) return loads;
        if (cid === stopsCollId) return stops;
        return [];
      };

      const routes = await extractCandidateRoutes(companyId);
      assert.equal(routes.length, 0);
    });
  });

  describe('Candidate Pool Cache & Invalidation', () => {
    it('invalidateCandidatePool marks cached entry as dirty', () => {
      candidatePoolCache.set(companyId, {
        routes: [],
        partials: [],
        timestamp: Date.now(),
        dirty: false,
      });

      assert.equal(candidatePoolCache.get(companyId)?.dirty, false);
      invalidateCandidatePool(companyId, 'test mutation');
      assert.equal(candidatePoolCache.get(companyId)?.dirty, true);
    });

    it('onRecordMutation marks suggestions as stale and emits ltl:updated when shipment is assigned', async () => {
      let statusUpdatedCalled = false;
      const staleSuggestions: LtlSuggestion[] = [
        {
          id: 'sugg-99',
          company_id: companyId,
          partial_load_id: null,
          shipment_id: 'sh-assigned-now',
          load_id: 'ld-active',
          route_id: 'ld-active',
          route_label: 'Route 1',
          partial_label: 'Partial 1',
          detour_km: 12.5,
          detour_min: 15,
          added_revenue_eur: 300,
          margin_eur: 150,
          score: 85,
          status: 'stale',
          created_at: new Date(),
        },
      ];

      ltlRepository.setSuggestionsStatusByShipment = async (cid, sid, status) => {
        if (cid === companyId && sid === 'sh-assigned-now' && status === 'stale') {
          statusUpdatedCalled = true;
          return staleSuggestions;
        }
        return [];
      };

      const mutatedShipment = mockRecord('sh-assigned-now', shipmentsCollId, {
        reference: 'SH-MUTATED',
        status: 'assigned',
        load: 'ld-active',
      });

      await onRecordMutation(companyId, 'Shipments', mutatedShipment);

      assert.equal(statusUpdatedCalled, true);
      const updateEmit = capturedEmits.find((e) => e.event === 'ltl:updated');
      assert.ok(updateEmit, 'ltl:updated event should be emitted');
      assert.equal((updateEmit?.payload as LtlSuggestion).id, 'sugg-99');
      assert.equal((updateEmit?.payload as LtlSuggestion).status, 'stale');
    });

    it('onRecordMutation marks suggestions as stale and emits ltl:updated when load departs (in_transit)', async () => {
      let statusUpdatedCalled = false;
      const staleSuggestions: LtlSuggestion[] = [
        {
          id: 'sugg-100',
          company_id: companyId,
          partial_load_id: null,
          shipment_id: 'sh-some',
          load_id: 'ld-departed',
          route_id: 'ld-departed',
          route_label: 'Route 2',
          partial_label: 'Partial 2',
          detour_km: 10,
          detour_min: 12,
          added_revenue_eur: 250,
          margin_eur: 120,
          score: 80,
          status: 'stale',
          created_at: new Date(),
        },
      ];

      ltlRepository.setSuggestionsStatusByLoad = async (cid, lid, status) => {
        if (cid === companyId && lid === 'ld-departed' && status === 'stale') {
          statusUpdatedCalled = true;
          return staleSuggestions;
        }
        return [];
      };

      const mutatedLoad = mockRecord('ld-departed', loadsCollId, {
        load_number: 'LD-DEPARTED',
        status: 'in_transit',
      });

      await onRecordMutation(companyId, 'Loads', mutatedLoad);

      assert.equal(statusUpdatedCalled, true);
      const updateEmit = capturedEmits.find((e) => e.event === 'ltl:updated');
      assert.ok(updateEmit, 'ltl:updated event should be emitted');
      assert.equal((updateEmit?.payload as LtlSuggestion).id, 'sugg-100');
    });
  });
});
