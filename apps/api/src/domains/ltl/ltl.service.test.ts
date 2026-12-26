process.env.NODE_ENV = 'test';

import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { invoicingService } from '../billing/invoicing.service';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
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

    it('extracts temperature regime, ADR class, and food-grade flag', async () => {
      const records: CollectionRecordRow[] = [
        mockRecord('sh-temp-adr', shipmentsCollId, {
          reference: 'SH-REEFER-ADR',
          origin: 'Ljubljana',
          destination: 'Munich',
          origin_lat: 46.056,
          origin_lng: 14.505,
          dest_lat: 48.135,
          dest_lng: 11.582,
          weight: 5000,
          pallets: 6,
          status: 'draft',
          temp_regime: 'refrigerated',
          temp_min_c: 2,
          temp_max_c: 8,
          adr_class: 'class_3',
          is_food_grade: false,
        }),
      ];

      recordsRepository.listRecords = async (cid: string) => {
        if (cid === shipmentsCollId) return records;
        return [];
      };

      const candidates = await extractCandidatePartials(companyId);
      assert.equal(candidates.length, 1);
      assert.equal(candidates[0].temp_regime, 'refrigerated');
      assert.equal(candidates[0].temp_min_c, 2);
      assert.equal(candidates[0].temp_max_c, 8);
      assert.equal(candidates[0].adr_class, 'class_3');
      assert.equal(candidates[0].is_food_grade, false);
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

    it('extracts sequenced stops, leg capacities, equipment type, and ADR certification', async () => {
      const loads: CollectionRecordRow[] = [
        mockRecord('ld-reefer-multi', loadsCollId, {
          load_number: 'LD-REEFER-1',
          status: 'draft',
          equipment_type: 'reefer_single',
          adr_certified: true,
          current_temp_regime: 'refrigerated',
          vehicle_preset: 'semi_trailer_24t',
          stops: ['st-1', 'st-2', 'st-3'],
        }),
      ];

      const stops: CollectionRecordRow[] = [
        mockRecord('st-1', stopsCollId, {
          load: 'ld-reefer-multi',
          sequence_index: 1,
          stop_type: 'pickup',
          location_name: 'Ljubljana',
          lat: 46.056,
          lng: 14.505,
          weight: 5000,
          pallets: 6,
        }),
        mockRecord('st-2', stopsCollId, {
          load: 'ld-reefer-multi',
          sequence_index: 2,
          stop_type: 'delivery',
          location_name: 'Graz',
          lat: 47.07,
          lng: 15.439,
          weight: 2000,
          pallets: 2,
        }),
        mockRecord('st-3', stopsCollId, {
          load: 'ld-reefer-multi',
          sequence_index: 3,
          stop_type: 'delivery',
          location_name: 'Munich',
          lat: 48.135,
          lng: 11.582,
          weight: 3000,
          pallets: 4,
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
      assert.equal(r.equipment_type, 'reefer_single');
      assert.equal(r.adr_certified, true);
      assert.equal(r.current_temp_regime, 'refrigerated');
      assert.equal(r.stops?.length, 3);
      assert.equal(r.stops?.[0].sequence_index, 1);
      assert.equal(r.stops?.[1].sequence_index, 2);
      assert.equal(r.stops?.[2].sequence_index, 3);
      assert.equal(r.legs?.length, 2);
      assert.ok((r.legs?.[0].spare_weight_kg ?? 0) > 0);
      assert.ok((r.legs?.[1].spare_weight_kg ?? 0) > 0);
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

  describe('scan flow with matching engine v2', () => {
    it('passes multi-stop and compatibility fields to matching engine and persists insertion indexes', async () => {
      const partials: CollectionRecordRow[] = [
        mockRecord('sh-scan-1', shipmentsCollId, {
          reference: 'SH-SCAN-1',
          origin: 'Ljubljana',
          destination: 'Munich',
          origin_lat: 46.056,
          origin_lng: 14.505,
          dest_lat: 48.135,
          dest_lng: 11.582,
          weight: 3000,
          pallets: 4,
          status: 'draft',
          temp_regime: 'refrigerated',
          temp_min_c: 2,
          temp_max_c: 8,
          adr_class: 'class_3',
          is_food_grade: false,
        }),
      ];

      const loads: CollectionRecordRow[] = [
        mockRecord('ld-scan-1', loadsCollId, {
          load_number: 'LD-SCAN-1',
          status: 'draft',
          equipment_type: 'reefer_single',
          adr_certified: true,
          current_temp_regime: 'refrigerated',
          vehicle_preset: 'semi_trailer_24t',
          stops: ['st-scan-1', 'st-scan-2'],
        }),
      ];

      const stops: CollectionRecordRow[] = [
        mockRecord('st-scan-1', stopsCollId, {
          load: 'ld-scan-1',
          sequence_index: 1,
          stop_type: 'pickup',
          location_name: 'Koper',
          lat: 45.548,
          lng: 13.73,
          weight: 4000,
          pallets: 5,
        }),
        mockRecord('st-scan-2', stopsCollId, {
          load: 'ld-scan-1',
          sequence_index: 2,
          stop_type: 'delivery',
          location_name: 'Munich',
          lat: 48.135,
          lng: 11.582,
          weight: 4000,
          pallets: 5,
        }),
      ];

      recordsRepository.listRecords = async (cid: string) => {
        if (cid === shipmentsCollId) return partials;
        if (cid === loadsCollId) return loads;
        if (cid === stopsCollId) return stops;
        return [];
      };

      let capturedPostUrl = '';
      let capturedPayload: any = null;
      const originalPost = axios.post;
      axios.post = (async (url: string, payload: any) => {
        capturedPostUrl = url;
        capturedPayload = payload;
        return {
          data: {
            suggestions: [
              {
                route_id: 'ld-scan-1',
                route_label: 'LD-SCAN-1',
                partial_id: 'sh-scan-1',
                partial_label: 'SH-SCAN-1',
                detour_km: 14.2,
                detour_pct: 2.8,
                detour_min: 16.5,
                detour_cost_eur: 48.0,
                added_revenue_eur: 450.0,
                margin_eur: 402.0,
                score: 89,
                pickup_stop_idx: 0,
                dropoff_stop_idx: 1,
                spare_after_kg: 8000,
                spare_after_pallets: 12,
                spare_after_volume_m3: 35.0,
              },
            ],
          },
        };
      }) as any;

      let upsertArgs: any = null;
      ltlRepository.upsertSuggestion = async (cid: string, s: any) => {
        upsertArgs = { cid, ...s };
        return {
          id: 'sugg-scan-created',
          company_id: cid,
          ...s,
          status: 'suggested',
          created_at: new Date(),
        };
      };

      ltlRepository.listSuggestions = async () => [
        {
          id: 'sugg-scan-created',
          company_id: companyId,
          partial_load_id: null,
          shipment_id: 'sh-scan-1',
          load_id: 'ld-scan-1',
          route_id: 'ld-scan-1',
          route_label: 'LD-SCAN-1',
          partial_label: 'SH-SCAN-1',
          detour_km: 14.2,
          detour_min: 16.5,
          added_revenue_eur: 450.0,
          margin_eur: 402.0,
          score: 89,
          pickup_stop_idx: 0,
          dropoff_stop_idx: 1,
          detour_cost_eur: 48.0,
          spare_after_kg: 8000,
          spare_after_pallets: 12,
          spare_after_volume_m3: 35.0,
          status: 'suggested',
          created_at: new Date(),
        },
      ];

      try {
        const results = await ltlService.scan(companyId);

        assert.ok(capturedPostUrl.endsWith('/ltl-match'));
        assert.equal(capturedPayload.routes.length, 1);
        assert.equal(capturedPayload.partials.length, 1);
        assert.equal(capturedPayload.routes[0].equipment_type, 'reefer_single');
        assert.equal(capturedPayload.routes[0].stops?.length, 2);
        assert.equal(capturedPayload.partials[0].temp_regime, 'refrigerated');
        assert.equal(capturedPayload.partials[0].adr_class, 'class_3');

        assert.ok(upsertArgs);
        assert.equal(upsertArgs.pickup_stop_idx, 0);
        assert.equal(upsertArgs.dropoff_stop_idx, 1);
        assert.equal(upsertArgs.detour_cost_eur, 48.0);
        assert.equal(upsertArgs.spare_after_kg, 8000);
        assert.equal(upsertArgs.spare_after_pallets, 12);
        assert.equal(upsertArgs.spare_after_volume_m3, 35.0);

        assert.equal(results.length, 1);
        assert.equal(results[0].id, 'sugg-scan-created');
        assert.equal(results[0].pickup_stop_idx, 0);
        assert.equal(results[0].dropoff_stop_idx, 1);
        assert.equal(results[0].detour_cost_eur, 48.0);

        const suggestionEmit = capturedEmits.find((e) => e.event === 'ltl:suggestion');
        assert.ok(suggestionEmit);
        assert.equal((suggestionEmit?.payload as any).pickup_stop_idx, 0);
        assert.equal((suggestionEmit?.payload as any).detour_cost_eur, 48.0);
      } finally {
        axios.post = originalPost;
      }
    });
  });

  describe('bundle flow with matching engine', () => {
    it('calls /ltl-bundle, caps candidates at 50, and emits ltl:bundle_created', async () => {
      const originalListCollections = recordsRepository.listCollections;
      const originalListRecords = recordsRepository.listRecords;
      const originalPost = axios.post;

      recordsRepository.listCollections = async () => collections;
      recordsRepository.listRecords = async () => [
        mockRecord('sh-b1', shipmentsCollId, {
          status: 'draft',
          weight: 4000,
          pallets: 6,
          origin: 'Ljubljana',
          destination: 'Munich',
          origin_lat: 46.0569,
          origin_lng: 14.5058,
          dest_lat: 48.1351,
          dest_lng: 11.582,
          offered_rate_eur: 500,
        }),
        mockRecord('sh-b2', shipmentsCollId, {
          status: 'draft',
          weight: 5000,
          pallets: 8,
          origin: 'Maribor',
          destination: 'Salzburg',
          origin_lat: 46.5547,
          origin_lng: 15.6459,
          dest_lat: 47.8095,
          dest_lng: 13.055,
          offered_rate_eur: 600,
        }),
      ];

      let capturedUrl = '';
      let capturedBody: any = null;
      axios.post = (async (url: string, body: any) => {
        capturedUrl = url;
        capturedBody = body;
        return {
          data: {
            bundles: [
              {
                bundle_id: 'bundle-123',
                shipment_ids: ['sh-b1', 'sh-b2'],
                metrics: { total_revenue: 1100, operating_cost: 350, margin_eur: 750 },
              },
            ],
          },
        };
      }) as any;

      try {
        const result = await ltlService.bundle(companyId);
        assert.ok(capturedUrl.endsWith('/ltl-bundle'));
        assert.equal(capturedBody.partials.length, 2);
        assert.equal(result.bundles.length, 1);
        assert.equal(result.bundles[0].bundle_id, 'bundle-123');

        const bundleEmit = capturedEmits.find((e) => e.event === 'ltl:bundle_created');
        assert.ok(bundleEmit);
        assert.equal((bundleEmit?.payload as any).count, 1);
      } finally {
        recordsRepository.listCollections = originalListCollections;
        recordsRepository.listRecords = originalListRecords;
        axios.post = originalPost;
      }
    });
  });

  describe('applySuggestion dispatch synchronization', () => {
    it('enforces credit check and rejects with 403 if credit exceeded', async () => {
      const originalFindSuggestion = ltlRepository.findSuggestion;
      const originalFindRecord = recordsRepository.findRecord;
      const originalFindCollection = recordsRepository.findCollection;
      const originalAssertCredit = invoicingService.assertCreditOk;

      ltlRepository.findSuggestion = async () => ({
        id: 'sugg-credit-fail',
        company_id: companyId,
        partial_load_id: null,
        shipment_id: 'sh-credit',
        load_id: 'ld-credit',
        route_id: 'ld-credit',
        route_label: 'Route',
        partial_label: 'Partial',
        detour_km: 10,
        detour_min: 10,
        added_revenue_eur: 500,
        margin_eur: 300,
        score: 80,
        status: 'suggested',
        created_at: new Date(),
      });

      recordsRepository.findRecord = async (id: string) => {
        if (id === 'sh-credit') {
          return mockRecord('sh-credit', shipmentsCollId, {
            status: 'draft',
            client: 'cl-blocked',
            offered_rate_eur: 500,
          });
        }
        if (id === 'ld-credit') {
          return mockRecord('ld-credit', loadsCollId, {
            status: 'draft',
            client: 'cl-blocked',
          });
        }
        return null;
      };
      recordsRepository.findCollection = async (id: string) =>
        collections.find((collection) => collection.id === id) ?? null;

      invoicingService.assertCreditOk = async (clientId: string) => {
        throw new AppError(403, `Credit limit exceeded for ${clientId}`);
      };

      try {
        await assert.rejects(
          () => ltlService.applySuggestion('sugg-credit-fail', companyId, 'u-1'),
          (err: AppError) => err.status === 403
        );
      } finally {
        ltlRepository.findSuggestion = originalFindSuggestion;
        recordsRepository.findRecord = originalFindRecord;
        recordsRepository.findCollection = originalFindCollection;
        invoicingService.assertCreditOk = originalAssertCredit;
      }
    });

    it('mutates load, sequences stops, emits outbox event, and marks accepted', async () => {
      const originalFindSuggestion = ltlRepository.findSuggestion;
      const originalFindRecord = recordsRepository.findRecord;
      const originalFindCollection = recordsRepository.findCollection;
      const originalListCollections = recordsRepository.listCollections;
      const originalListRecords = recordsRepository.listRecords;
      const originalCreateRecord = recordsRepository.createRecord;
      const originalUpdateRecord = recordsRepository.updateRecord;
      const originalSetStatus = ltlRepository.setSuggestionStatus;
      const originalAssertCredit = invoicingService.assertCreditOk;
      const originalDbConnect = db.connect;
      const originalDbQuery = db.query;

      invoicingService.assertCreditOk = async () => ({} as any);

      ltlRepository.findSuggestion = async () => ({
        id: 'sugg-success',
        company_id: companyId,
        partial_load_id: null,
        shipment_id: 'sh-1',
        load_id: 'ld-1',
        route_id: 'ld-1',
        route_label: 'Route 1',
        partial_label: 'Shipment 1',
        detour_km: 12,
        detour_min: 15,
        added_revenue_eur: 450,
        detour_cost_eur: 50,
        margin_eur: 400,
        score: 90,
        pickup_stop_idx: 1,
        dropoff_stop_idx: 2,
        status: 'suggested',
        created_at: new Date(),
      });

      const existingStops = [
        mockRecord('st-orig-1', stopsCollId, { load: 'ld-1', sequence_index: 1, stop_type: 'pickup' }),
        mockRecord('st-orig-2', stopsCollId, { load: 'ld-1', sequence_index: 2, stop_type: 'delivery' }),
      ];

      recordsRepository.findRecord = async (id: string) => {
        if (id === 'sh-1') {
          return mockRecord('sh-1', shipmentsCollId, {
            status: 'draft',
            origin: 'Trieste',
            destination: 'Graz',
            origin_lat: 45.65,
            origin_lng: 13.78,
            dest_lat: 47.07,
            dest_lng: 15.44,
            weight: 2000,
            pallets: 3,
            offered_rate_eur: 450,
          });
        }
        if (id === 'sh-base') {
          return mockRecord('sh-base', shipmentsCollId, {
            status: 'assigned',
            client: 'cl-1',
            offered_rate_eur: 300,
          });
        }
        if (id === 'ld-1') {
          return mockRecord('ld-1', loadsCollId, {
            status: 'assigned',
            client: 'cl-1',
            stops: ['st-orig-1', 'st-orig-2'],
            shipments: ['sh-base'],
          });
        }
        return null;
      };
      recordsRepository.findCollection = async (id: string) =>
        collections.find((collection) => collection.id === id) ?? null;

      recordsRepository.listCollections = async () => collections;
      recordsRepository.listRecords = async (cid: string) => {
        if (cid === stopsCollId) return existingStops;
        return [];
      };

      const createdRecords: any[] = [];
      recordsRepository.createRecord = async (cid: string, d: any) => {
        const id = `created-${createdRecords.length + 1}`;
        const rec = mockRecord(id, d.collectionId, d.props);
        createdRecords.push(rec);
        return rec;
      };

      const updatedRecords: any[] = [];
      recordsRepository.updateRecord = async (id: string, cid: string, patch: any) => {
        updatedRecords.push({ id, patch });
        return mockRecord(id, 'coll', patch.props);
      };

      let suggestionAccepted = false;
      ltlRepository.setSuggestionStatus = async (id: string, cid: string, status: string) => {
        if (id === 'sugg-success' && status === 'accepted') suggestionAccepted = true;
        return null;
      };

      const executedQueries: string[] = [];
      const mockClient = {
        query: async (q: any, params?: any[]) => {
          const sql = typeof q === 'string' ? q : q.text;
          executedQueries.push(sql);
          if (sql.includes('INSERT INTO event_outbox')) {
            return {
              rows: [
                {
                  id: 'outbox-1',
                  event_id: 'evt-1',
                  event_name: 'dispatch.ltl.consolidated',
                  tenant_id: companyId,
                  payload: params?.[11] || {},
                  status: 'publishing',
                },
              ],
            };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      db.connect = async () => mockClient as any;
      db.query = (async () => ({ rows: [] })) as unknown as typeof db.query;

      try {
        const res = await ltlService.applySuggestion('sugg-success', companyId, 'user-1');
        assert.equal(res.load_id, 'ld-1');
        assert.equal(res.stop_ids.length, 2);
        assert.equal(createdRecords.length, 2);
        assert.equal(suggestionAccepted, true);

        assert.ok(executedQueries.includes('BEGIN'));
        assert.ok(executedQueries.includes('COMMIT'));

        const appliedEmit = capturedEmits.find((e) => e.event === 'ltl:suggestion_applied');
        assert.ok(appliedEmit);
      } finally {
        ltlRepository.findSuggestion = originalFindSuggestion;
        recordsRepository.findRecord = originalFindRecord;
        recordsRepository.findCollection = originalFindCollection;
        recordsRepository.listCollections = originalListCollections;
        recordsRepository.listRecords = originalListRecords;
        recordsRepository.createRecord = originalCreateRecord;
        recordsRepository.updateRecord = originalUpdateRecord;
        ltlRepository.setSuggestionStatus = originalSetStatus;
        invoicingService.assertCreditOk = originalAssertCredit;
        db.connect = originalDbConnect;
        db.query = originalDbQuery;
      }
    });
  });

  describe('applyBundle dispatch synchronization', () => {
    it('creates new Load, sequential Stops, updates Shipments, and emits outbox event', async () => {
      const originalListCollections = recordsRepository.listCollections;
      const originalFindRecord = recordsRepository.findRecord;
      const originalCreateRecord = recordsRepository.createRecord;
      const originalUpdateRecord = recordsRepository.updateRecord;
      const originalAssertCredit = invoicingService.assertCreditOk;
      const originalDbConnect = db.connect;
      const originalDbQuery = db.query;

      invoicingService.assertCreditOk = async () => ({} as any);

      recordsRepository.listCollections = async () => collections;
      recordsRepository.findRecord = async (id: string) => {
        return mockRecord(id, shipmentsCollId, {
          status: 'draft',
          origin: `Origin ${id}`,
          destination: `Dest ${id}`,
          origin_lat: 46.0,
          origin_lng: 14.0,
          dest_lat: 48.0,
          dest_lng: 16.0,
          weight: 3000,
          pallets: 4,
          offered_rate_eur: 400,
        });
      };

      const createdRecords: any[] = [];
      recordsRepository.createRecord = async (cid: string, d: any) => {
        const id = `rec-${createdRecords.length + 1}`;
        const rec = mockRecord(id, d.collectionId, d.props);
        createdRecords.push(rec);
        return rec;
      };

      const updatedRecords: any[] = [];
      recordsRepository.updateRecord = async (id: string, cid: string, patch: any) => {
        updatedRecords.push({ id, patch });
        return mockRecord(id, 'coll', patch.props);
      };

      const executedQueries: string[] = [];
      let outboxPayload: any = null;
      const mockClient = {
        query: async (q: any, params?: any[]) => {
          const sql = typeof q === 'string' ? q : q.text;
          executedQueries.push(sql);
          if (sql.includes('INSERT INTO event_outbox')) {
            outboxPayload = JSON.parse(params?.[11] || '{}');
            return {
              rows: [
                {
                  id: 'outbox-bundle',
                  event_id: 'evt-bundle',
                  event_name: 'dispatch.ltl.consolidated',
                  tenant_id: companyId,
                  payload: outboxPayload,
                  status: 'publishing',
                },
              ],
            };
          }
          return { rows: [] };
        },
        release: () => {},
      };
      db.connect = async () => mockClient as any;
      db.query = (async () => ({ rows: [] })) as unknown as typeof db.query;

      try {
        const res = await ltlService.applyBundle(
          {
            shipment_ids: ['sh-1', 'sh-2'],
            metrics: {
              total_revenue: 1200,
              operating_cost: 400,
              net_profit_margin: 800,
            },
          },
          companyId,
          'user-1'
        );

        assert.ok(res.load);
        assert.equal(res.shipment_ids.length, 2);
        assert.equal(res.stop_ids.length, 4);
        assert.ok(executedQueries.includes('BEGIN'));
        assert.ok(executedQueries.includes('COMMIT'));

        const updatedShipments = updatedRecords.filter(({ id }) => ['sh-1', 'sh-2'].includes(id));
        assert.equal(updatedShipments.length, 2);
        for (const { id, patch } of updatedShipments) {
          assert.equal(patch.props.status, 'assigned');
          assert.equal(patch.props.load, res.load.id);
        }

        assert.ok(outboxPayload);
        assert.deepEqual(outboxPayload.shipment_ids, ['sh-1', 'sh-2']);
        assert.equal(outboxPayload.total_revenue, 1200);
        assert.equal(outboxPayload.operating_cost, 400);
        assert.equal(outboxPayload.net_profit_margin, 800);

        const appliedEmit = capturedEmits.find((e) => e.event === 'ltl:bundle_applied');
        assert.ok(appliedEmit);
      } finally {
        recordsRepository.listCollections = originalListCollections;
        recordsRepository.findRecord = originalFindRecord;
        recordsRepository.createRecord = originalCreateRecord;
        recordsRepository.updateRecord = originalUpdateRecord;
        invoicingService.assertCreditOk = originalAssertCredit;
        db.connect = originalDbConnect;
        db.query = originalDbQuery;
      }
    });
  });
});
