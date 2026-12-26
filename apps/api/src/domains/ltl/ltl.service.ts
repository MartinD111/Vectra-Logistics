// Silent LTL matching (Phase 7 & Phase 73). Continuously (on demand / on a scan) cross-
// references the fleet's active FTL routes against unassigned partial loads,
// delegating the detour maths to the FastAPI engine (/ltl-match). Profitable
// insertions are persisted and pushed live to the dispatcher's dashboard as
// 'ltl:suggestion' — empty truck space that could be earning money.

import axios from 'axios';
import { z } from 'zod';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordEvent } from '../../core/events/activityLog';
import { ltlRepository, PartialLoad, LtlSuggestion } from './ltl.repository';
import { recordsRepository } from '../records/records.repository';
import { assertLoadCredit, assertRecordAssignmentCredit } from '../fleet/dispatch-credit.service';
import { createDurableEventEnvelope, insertDurableEvent, publishDurableEvent } from '../../core/events/outbox';
import { db } from '../../core/db';
import { CollectionRecordRow } from '../records/records.types';
import { resolveLocationCoordinates } from './gazetteer';
import { resolveVehicleCapacity, simulateRouteLegCapacity, deriveVolumeM3 } from './capacity';
import {
  EnginePoint,
  EngineRoute,
  EngineRouteStop,
  EngineRouteLeg,
  EnginePartial,
  EngineSuggestion,
  CandidatePoolCacheEntry,
  TemperatureRegime,
  AdrClass,
  EquipmentType,
} from './ltl.types';

const ENGINE_URL = process.env.MATCHING_ENGINE_URL || 'http://matching-engine:8000';

export const CreatePartialSchema = z.object({
  label: z.string().min(1).max(120),
  origin: z.string().min(1).max(80),
  destination: z.string().min(1).max(80),
  origin_lat: z.number(),
  origin_lng: z.number(),
  dest_lat: z.number(),
  dest_lng: z.number(),
  weight_kg: z.number().int().min(1).max(24000),
  offered_rate_eur: z.number().min(0).max(100000),
});

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lon2 - lon1) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// ── Candidate Pool Caching ──
export const candidatePoolCache = new Map<string, CandidatePoolCacheEntry>();
export const CACHE_TTL_MS = 60000; // 60s TTL

const invalidationTimers = new Map<string, NodeJS.Timeout>();

export function invalidateCandidatePool(companyId: string, reason: string): void {
  const entry = candidatePoolCache.get(companyId);
  if (entry) entry.dirty = true;

  if (invalidationTimers.has(companyId)) {
    clearTimeout(invalidationTimers.get(companyId)!);
  }
  const timer = setTimeout(() => {
    emitToRoom(`company:${companyId}`, 'ltl:pool_invalidated', {
      companyId,
      reason,
      timestamp: Date.now(),
    });
    invalidationTimers.delete(companyId);
  }, 500);
  invalidationTimers.set(companyId, timer);
}

export async function onRecordMutation(
  companyId: string,
  collectionName: string,
  record: CollectionRecordRow
): Promise<void> {
  const norm = (collectionName || '').toLowerCase();
  const p = record.props || {};

  if (norm === 'shipments') {
    if (p.load || p.status !== 'draft') {
      const invalidated = await ltlRepository.setSuggestionsStatusByShipment(companyId, record.id, 'stale');
      for (const s of invalidated) {
        emitToRoom(`company:${companyId}`, 'ltl:updated', s);
      }
    }
  } else if (norm === 'loads') {
    if (['in_transit', 'delivered', 'completed', 'cancelled'].includes(String(p.status))) {
      const invalidated = await ltlRepository.setSuggestionsStatusByLoad(companyId, record.id, 'stale');
      for (const s of invalidated) {
        emitToRoom(`company:${companyId}`, 'ltl:updated', s);
      }
    }
  }

  if (['shipments', 'loads', 'stops'].includes(norm)) {
    invalidateCandidatePool(companyId, `${collectionName} mutated`);
  }
}

// ── Candidate Extraction ──
export async function extractCandidatePartials(companyId: string): Promise<EnginePartial[]> {
  const collections = await recordsRepository.listCollections(companyId);
  const shipmentsColl = collections.find((c) => c.name.toLowerCase() === 'shipments');
  if (!shipmentsColl) return [];

  const records = await recordsRepository.listRecords(shipmentsColl.id, companyId);
  const candidates: EnginePartial[] = [];

  for (const record of records) {
    const p = record.props || {};

    if (p.status !== 'draft') continue;
    if (p.load && String(p.load).trim() !== '') continue;
    if (p.force_ftl === true || p.force_ftl === 'true') continue;

    const weight = Number(p.weight) || 0;
    if (weight <= 0 || weight >= 20000) continue;

    const pallets = Number(p.pallets) || 0;
    if (pallets > 24) continue;

    let originLat = Number(p.origin_lat);
    let originLng = Number(p.origin_lng);
    let destLat = Number(p.dest_lat);
    let destLng = Number(p.dest_lng);

    let needsUpdate = false;
    const newProps = { ...p };

    if (isNaN(originLat) || isNaN(originLng) || originLat === 0 || originLng === 0) {
      const res = await resolveLocationCoordinates(String(p.origin || ''));
      if (res.status === 'resolved' && res.lat !== 0 && res.lng !== 0) {
        originLat = res.lat;
        originLng = res.lng;
        newProps.origin_lat = originLat;
        newProps.origin_lng = originLng;
        needsUpdate = true;
      }
    }

    if (isNaN(destLat) || isNaN(destLng) || destLat === 0 || destLng === 0) {
      const res = await resolveLocationCoordinates(String(p.destination || ''));
      if (res.status === 'resolved' && res.lat !== 0 && res.lng !== 0) {
        destLat = res.lat;
        destLng = res.lng;
        newProps.dest_lat = destLat;
        newProps.dest_lng = destLng;
        needsUpdate = true;
      }
    }

    if (
      isNaN(originLat) ||
      isNaN(originLng) ||
      originLat === 0 ||
      originLng === 0 ||
      isNaN(destLat) ||
      isNaN(destLng) ||
      destLat === 0 ||
      destLng === 0
    ) {
      newProps.coordinates_status = 'unresolved';
      await recordsRepository.updateRecord(record.id, companyId, { props: newProps });
      continue;
    }

    if (needsUpdate) {
      newProps.coordinates_status = 'resolved';
      await recordsRepository.updateRecord(record.id, companyId, { props: newProps });
    }

    const volumeM3 = deriveVolumeM3(p);
    let rate = Number(p.offered_rate_eur);
    if (isNaN(rate) || rate <= 0) {
      const dist = haversineKm(originLat, originLng, destLat, destLng) * 1.27;
      rate = Math.round(dist * 1.6);
    }

    const tempRegime = (p.temp_regime as TemperatureRegime) || 'ambient';
    const tempMinC =
      p.temp_min_c !== undefined && p.temp_min_c !== null && p.temp_min_c !== '' && !isNaN(Number(p.temp_min_c))
        ? Number(p.temp_min_c)
        : undefined;
    const tempMaxC =
      p.temp_max_c !== undefined && p.temp_max_c !== null && p.temp_max_c !== '' && !isNaN(Number(p.temp_max_c))
        ? Number(p.temp_max_c)
        : undefined;
    const adrClass = (p.adr_class as AdrClass) || 'none';
    const isFoodGrade = Boolean(p.is_food_grade);

    candidates.push({
      id: record.id,
      label: (p.reference as string) || (p.label as string) || `Shipment ${record.id.slice(0, 8)}`,
      weight_kg: weight,
      pallets,
      volume_m3: volumeM3,
      rate_eur: rate,
      pickup: { lat: originLat, lng: originLng },
      dropoff: { lat: destLat, lng: destLng },
      temp_regime: tempRegime,
      temp_min_c: tempMinC,
      temp_max_c: tempMaxC,
      adr_class: adrClass,
      is_food_grade: isFoodGrade,
    });
  }

  return candidates;
}

export async function extractCandidateRoutes(companyId: string): Promise<EngineRoute[]> {
  const collections = await recordsRepository.listCollections(companyId);
  const loadsColl = collections.find((c) => c.name.toLowerCase() === 'loads');
  const stopsColl = collections.find((c) => c.name.toLowerCase() === 'stops');
  const shipmentsColl = collections.find((c) => c.name.toLowerCase() === 'shipments');

  if (!loadsColl || !stopsColl) return [];

  const [loadRecords, stopRecords, shipmentRecords] = await Promise.all([
    recordsRepository.listRecords(loadsColl.id, companyId),
    recordsRepository.listRecords(stopsColl.id, companyId),
    shipmentsColl ? recordsRepository.listRecords(shipmentsColl.id, companyId) : Promise.resolve([]),
  ]);

  const candidateRoutes: EngineRoute[] = [];

  for (const load of loadRecords) {
    const lp = load.props || {};
    const status = String(lp.status || 'draft');
    if (!['draft', 'assigned', 'dispatched'].includes(status)) continue;

    const loadStopIds = Array.isArray(lp.stops) ? new Set(lp.stops.map(String)) : new Set<string>();
    const loadStops = stopRecords.filter((st) => {
      const sp = st.props || {};
      return String(sp.load) === load.id || loadStopIds.has(st.id);
    });

    if (loadStops.length < 2) continue;
    loadStops.sort(
      (a, b) => (Number(a.props?.sequence_index) || 0) - (Number(b.props?.sequence_index) || 0)
    );

    let stopsValid = true;
    for (const st of loadStops) {
      const sp = st.props || {};
      let lat = Number(sp.lat);
      let lng = Number(sp.lng);
      if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) {
        const locQuery = String(sp.address || sp.location_name || '');
        const res = await resolveLocationCoordinates(locQuery);
        if (res.status === 'resolved' && res.lat !== 0 && res.lng !== 0) {
          sp.lat = res.lat;
          sp.lng = res.lng;
          sp.coordinates_status = 'resolved';
          await recordsRepository.updateRecord(st.id, companyId, { props: sp });
        } else {
          sp.coordinates_status = 'unresolved';
          await recordsRepository.updateRecord(st.id, companyId, { props: sp });
          stopsValid = false;
          break;
        }
      }
    }
    if (!stopsValid) continue;

    const loadShipmentIds = Array.isArray(lp.shipments) ? new Set(lp.shipments.map(String)) : new Set<string>();
    const loadShipments = shipmentRecords.filter((sh) => {
      const shp = sh.props || {};
      return String(shp.load) === load.id || loadShipmentIds.has(sh.id);
    });

    const limits = resolveVehicleCapacity(lp);
    const sim = simulateRouteLegCapacity(limits, loadStops, loadShipments);

    if (
      sim.hasOverload ||
      sim.bottleneckSpareWeightKg < 500 ||
      sim.bottleneckSparePallets < 1 ||
      sim.bottleneckSpareVolumeM3 < 2.0
    ) {
      continue;
    }

    const firstStop = loadStops[0];
    const lastStop = loadStops[loadStops.length - 1];

    const equipmentType = (lp.equipment_type as EquipmentType) || 'ambient_curtainsider';
    const adrCertified = Boolean(lp.adr_certified);
    const currentTempRegime = (lp.current_temp_regime as TemperatureRegime) || 'ambient';

    const engineStops: EngineRouteStop[] = loadStops.map((st, idx) => ({
      id: st.id,
      sequence_index: Number(st.props?.sequence_index) || (idx + 1),
      stop_type: (st.props?.stop_type as 'pickup' | 'delivery' | 'relay') || 'relay',
      lat: Number(st.props?.lat),
      lng: Number(st.props?.lng),
      location_name: (st.props?.location_name as string) || (st.props?.address as string) || undefined,
    }));

    const engineLegs: EngineRouteLeg[] = sim.legs.map((l, idx) => ({
      from_stop_idx: idx,
      to_stop_idx: idx + 1,
      spare_weight_kg: l.remainingWeightKg,
      spare_pallets: l.remainingPallets,
      spare_volume_m3: l.remainingVolumeM3,
    }));

    const adrClassSet = new Set<AdrClass>();
    let isFoodGradeLoad = false;
    for (const sh of loadShipments) {
      const shp = sh.props || {};
      if (shp.adr_class && shp.adr_class !== 'none') {
        adrClassSet.add(shp.adr_class as AdrClass);
      }
      if (shp.is_food_grade) {
        isFoodGradeLoad = true;
      }
    }

    candidateRoutes.push({
      id: load.id,
      label: (lp.load_number as string) || (lp.label as string) || `Load ${load.id.slice(0, 8)}`,
      origin: { lat: Number(firstStop.props?.lat), lng: Number(firstStop.props?.lng) },
      destination: { lat: Number(lastStop.props?.lat), lng: Number(lastStop.props?.lng) },
      spare_kg: sim.bottleneckSpareWeightKg,
      spare_pallets: sim.bottleneckSparePallets,
      spare_volume_m3: sim.bottleneckSpareVolumeM3,
      stops: engineStops,
      legs: engineLegs,
      equipment_type: equipmentType,
      adr_certified: adrCertified,
      current_temp_regime: currentTempRegime,
      adr_classes: Array.from(adrClassSet),
      is_food_grade: isFoodGradeLoad,
    });
  }

  return candidateRoutes;
}

class LtlService {
  listSuggestions(companyId: string): Promise<LtlSuggestion[]> {
    return ltlRepository.listSuggestions(companyId);
  }

  listPartials(companyId: string): Promise<PartialLoad[]> {
    return ltlRepository.listPartials(companyId);
  }

  createPartial(companyId: string, body: unknown): Promise<PartialLoad> {
    const parsed = CreatePartialSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    return ltlRepository.createPartial(companyId, parsed.data);
  }

  extractCandidatePartials = extractCandidatePartials;
  extractCandidateRoutes = extractCandidateRoutes;
  invalidateCandidatePool = invalidateCandidatePool;
  onRecordMutation = onRecordMutation;

  /**
   * Run a scan: gather candidate partials + active routes from collection records,
   * consult the FastAPI matching engine (/ltl-match), persist suggestions,
   * and push each new one live.
   */
  async scan(companyId: string): Promise<LtlSuggestion[]> {
    const now = Date.now();
    const cached = candidatePoolCache.get(companyId);
    let routes: EngineRoute[];
    let partials: EnginePartial[];

    if (cached && !cached.dirty && now - cached.timestamp < CACHE_TTL_MS) {
      routes = cached.routes;
      partials = cached.partials;
    } else {
      [partials, routes] = await Promise.all([
        extractCandidatePartials(companyId),
        extractCandidateRoutes(companyId),
      ]);
      candidatePoolCache.set(companyId, {
        routes,
        partials,
        timestamp: now,
        dirty: false,
      });
    }

    if (partials.length === 0 || routes.length === 0) {
      return this.listSuggestions(companyId);
    }

    let engineSuggestions: EngineSuggestion[] = [];
    try {
      const { data } = await axios.post(
        `${ENGINE_URL}/ltl-match`,
        { routes, partials },
        { timeout: 15000 }
      );
      engineSuggestions = data?.suggestions ?? [];
    } catch (err) {
      throw new AppError(502, `Matching engine unavailable: ${(err as Error).message}`);
    }

    const saved: LtlSuggestion[] = [];
    for (const s of engineSuggestions) {
      const suggestion = await ltlRepository.upsertSuggestion(companyId, {
        shipment_id: s.partial_id,
        load_id: s.route_id,
        route_id: s.route_id,
        route_label: s.route_label,
        partial_label: s.partial_label,
        detour_km: s.detour_km,
        detour_min: s.detour_min,
        added_revenue_eur: s.added_revenue_eur,
        margin_eur: s.margin_eur,
        score: s.score,
        pickup_stop_idx: s.pickup_stop_idx,
        dropoff_stop_idx: s.dropoff_stop_idx,
        detour_cost_eur: s.detour_cost_eur,
        spare_after_kg: s.spare_after_kg,
        spare_after_pallets: s.spare_after_pallets,
        spare_after_volume_m3: s.spare_after_volume_m3,
      });
      emitToRoom(`company:${companyId}`, 'ltl:suggestion', suggestion);
      saved.push(suggestion);
    }

    if (saved.length > 0) {
      await recordEvent({
        tenantId: companyId,
        verb: 'ltl.scan.suggested',
        objectType: 'ltl_scan',
        objectId: null,
        payload: { count: saved.length, top_margin: saved[0]?.margin_eur ?? null },
      });
    }

    return this.listSuggestions(companyId);
  }

  async accept(id: string, companyId: string, userId: string | null): Promise<LtlSuggestion> {
    const s = await ltlRepository.findSuggestion(id, companyId);
    if (!s) throw new AppError(404, 'Suggestion not found');
    const updated = await ltlRepository.setSuggestionStatus(id, companyId, 'accepted');
    if (s.partial_load_id) {
      await ltlRepository.setPartialStatus(s.partial_load_id, companyId, 'matched');
    }
    emitToRoom(`company:${companyId}`, 'ltl:updated', updated);
    await recordEvent({
      tenantId: companyId,
      actorId: userId,
      verb: 'ltl.accepted',
      objectType: 'ltl_suggestion',
      objectId: id,
      payload: { route: s.route_label, partial: s.partial_label, margin: s.margin_eur },
    });
    return updated!;
  }

  async dismiss(id: string, companyId: string): Promise<LtlSuggestion> {
    const s = await ltlRepository.findSuggestion(id, companyId);
    if (!s) throw new AppError(404, 'Suggestion not found');
    const updated = await ltlRepository.setSuggestionStatus(id, companyId, 'dismissed');
    emitToRoom(`company:${companyId}`, 'ltl:updated', updated);
    return updated!;
  }

  async bundle(
    companyId: string,
    options?: { max_detour_pct?: number; max_shipments_per_bundle?: number }
  ): Promise<{ bundles: any[] }> {
    const allPartials = await this.extractCandidatePartials(companyId);
    const partials = allPartials.slice(0, 50);
    if (partials.length === 0) return { bundles: [] };

    try {
      const { data } = await axios.post(
        `${ENGINE_URL}/ltl-bundle`,
        {
          partials,
          max_detour_pct: options?.max_detour_pct ?? 30.0,
          max_shipments_per_bundle: options?.max_shipments_per_bundle ?? 5,
        },
        { timeout: 15000 }
      );

      const bundles = data?.bundles ?? [];
      emitToRoom(`company:${companyId}`, 'ltl:bundle_created', { count: bundles.length });

      return { bundles };
    } catch (err) {
      throw new AppError(502, `Matching engine unavailable: ${(err as Error).message}`);
    }
  }

  async applySuggestion(
    id: string,
    companyId: string,
    userId: string | null
  ): Promise<{ suggestion: LtlSuggestion; load_id: string; stop_ids: string[] }> {
    const s = await ltlRepository.findSuggestion(id, companyId);
    if (!s) throw new AppError(404, 'Suggestion not found');

    const shipmentId = s.shipment_id || s.partial_load_id;
    const loadId = s.load_id || s.route_id;
    if (!shipmentId || !loadId) {
      throw new AppError(400, 'Suggestion is missing shipment or load reference');
    }

    const [shipment, load] = await Promise.all([
      recordsRepository.findRecord(shipmentId, companyId),
      recordsRepository.findRecord(loadId, companyId),
    ]);

    if (!shipment) throw new AppError(404, 'Shipment not found');
    if (!load) throw new AppError(404, 'Load not found');

    await assertRecordAssignmentCredit(companyId, 'shipments', {
      ...shipment.props,
      load: load.id,
      status: 'assigned',
    }, shipment.id);

    const collections = await recordsRepository.listCollections(companyId);
    const stopsColl = collections.find((c) => c.name.toLowerCase() === 'stops');
    if (!stopsColl) throw new AppError(404, 'Stops collection not found');

    const client = await db.connect();
    let outboxRow;
    const createdStopIds: string[] = [];

    try {
      await client.query('BEGIN');

      const allStops = await recordsRepository.listRecords(stopsColl.id, companyId);
      const loadStops = allStops
        .filter((st) => String(st.props?.load) === load.id)
        .sort((a, b) => (Number(a.props?.sequence_index) || 0) - (Number(b.props?.sequence_index) || 0));

      const pickupStop = await recordsRepository.createRecord(
        companyId,
        {
          collectionId: stopsColl.id,
          parentRecordId: null,
          props: {
            load: load.id,
            shipment: shipment.id,
            stop_type: 'pickup',
            location_name: shipment.props?.origin || 'Pickup',
            lat: Number(shipment.props?.origin_lat) || 0,
            lng: Number(shipment.props?.origin_lng) || 0,
            weight: Number(shipment.props?.weight) || 0,
            pallets: Number(shipment.props?.pallets) || 0,
          },
          createdBy: userId,
        },
        client
      );
      createdStopIds.push(pickupStop.id);

      const deliveryStop = await recordsRepository.createRecord(
        companyId,
        {
          collectionId: stopsColl.id,
          parentRecordId: null,
          props: {
            load: load.id,
            shipment: shipment.id,
            stop_type: 'delivery',
            location_name: shipment.props?.destination || 'Delivery',
            lat: Number(shipment.props?.dest_lat) || 0,
            lng: Number(shipment.props?.dest_lng) || 0,
            weight: Number(shipment.props?.weight) || 0,
            pallets: Number(shipment.props?.pallets) || 0,
          },
          createdBy: userId,
        },
        client
      );
      createdStopIds.push(deliveryStop.id);

      const updatedStops = [...loadStops];
      const pIdx = Math.min(Math.max(0, s.pickup_stop_idx ?? updatedStops.length), updatedStops.length);
      updatedStops.splice(pIdx, 0, pickupStop);
      const dIdx = Math.min(Math.max(pIdx + 1, s.dropoff_stop_idx ?? updatedStops.length), updatedStops.length);
      updatedStops.splice(dIdx, 0, deliveryStop);

      for (let i = 0; i < updatedStops.length; i++) {
        const st = updatedStops[i];
        const seq = i + 1;
        await recordsRepository.updateRecord(
          st.id,
          companyId,
          {
            props: { ...st.props, sequence_index: seq },
          },
          client
        );
      }

      const currentShipments = Array.isArray(load.props?.shipments) ? load.props.shipments : [];
      const newShipments = [...new Set([...currentShipments, shipment.id])];
      await recordsRepository.updateRecord(
        load.id,
        companyId,
        {
          props: {
            ...load.props,
            stops: updatedStops.map((st) => st.id),
            shipments: newShipments,
          },
        },
        client
      );

      await recordsRepository.updateRecord(
        shipment.id,
        companyId,
        {
          props: {
            ...shipment.props,
            load: load.id,
            status: 'assigned',
          },
        },
        client
      );

      const updatedSuggestion = await ltlRepository.setSuggestionStatus(id, companyId, 'accepted', client);
      if (s.partial_load_id) {
        await ltlRepository.setPartialStatus(s.partial_load_id, companyId, 'matched');
      }

      const event = createDurableEventEnvelope({
        eventName: 'dispatch.ltl.consolidated',
        tenantId: companyId,
        actorId: userId,
        objectType: 'ltl_consolidation',
        objectId: id,
        payload: {
          load_id: load.id,
          shipment_ids: [shipment.id],
          stop_ids: createdStopIds,
          total_revenue: Number(s.added_revenue_eur) || 0,
          operating_cost: Number(s.detour_cost_eur) || 0,
          net_profit_margin: Number(s.margin_eur) || 0,
        },
      });

      outboxRow = await insertDurableEvent(client, event);

      await client.query('COMMIT');

      if (outboxRow) {
        await publishDurableEvent(outboxRow);
      }

      emitToRoom(`company:${companyId}`, 'ltl:updated', updatedSuggestion);
      emitToRoom(`company:${companyId}`, 'ltl:suggestion_applied', {
        suggestion_id: id,
        load_id: load.id,
        stop_ids: createdStopIds,
      });

      await recordEvent({
        tenantId: companyId,
        actorId: userId,
        verb: 'ltl.accepted',
        objectType: 'ltl_suggestion',
        objectId: id,
        payload: { route: s.route_label, partial: s.partial_label, margin: s.margin_eur, load_id: load.id },
      });

      return {
        suggestion: updatedSuggestion || s,
        load_id: load.id,
        stop_ids: createdStopIds,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async applyBundle(
    bundlePayload: any,
    companyId: string,
    userId: string | null
  ): Promise<{ load: CollectionRecordRow; stop_ids: string[]; shipment_ids: string[] }> {
    const shipmentIds: string[] = Array.isArray(bundlePayload?.shipment_ids)
      ? bundlePayload.shipment_ids
      : [];
    if (shipmentIds.length === 0) {
      throw new AppError(400, 'Bundle must contain at least one shipment_id');
    }

    const collections = await recordsRepository.listCollections(companyId);
    const loadsColl = collections.find((c) => c.name.toLowerCase() === 'loads');
    const stopsColl = collections.find((c) => c.name.toLowerCase() === 'stops');
    const shipmentsColl = collections.find((c) => c.name.toLowerCase() === 'shipments');

    if (!loadsColl || !stopsColl || !shipmentsColl) {
      throw new AppError(404, 'Required dispatch collections (loads, stops, shipments) not found');
    }

    const shipments: CollectionRecordRow[] = [];
    for (const sid of shipmentIds) {
      const sh = await recordsRepository.findRecord(sid, companyId);
      if (!sh) throw new AppError(404, `Shipment ${sid} not found`);
      shipments.push(sh);
    }

    const loadStatus = bundlePayload.vehicle_id || bundlePayload.driver_id ? 'assigned' : 'draft';
    await assertLoadCredit(
      companyId,
      {
        status: loadStatus,
        shipments: shipmentIds,
      },
      {
        extraShipments: shipments,
        requireClient: loadStatus === 'assigned',
      }
    );

    const client = await db.connect();
    let outboxRow;
    const createdStopIds: string[] = [];

    try {
      await client.query('BEGIN');

      const totalRevenue = Number(bundlePayload.metrics?.total_revenue) || 0;
      const operatingCost = Number(bundlePayload.metrics?.operating_cost) || 0;
      const netProfitMargin = Number(bundlePayload.metrics?.margin_eur ?? bundlePayload.metrics?.net_profit_margin) || 0;

      const loadRecord = await recordsRepository.createRecord(
        companyId,
        {
          collectionId: loadsColl.id,
          parentRecordId: null,
          props: {
            reference: `LTL-BUNDLE-${Date.now().toString().slice(-6)}`,
            status: loadStatus,
            vehicle: bundlePayload.vehicle_id ?? null,
            driver: bundlePayload.driver_id ?? null,
            shipments: shipmentIds,
            stops: [],
            total_revenue: totalRevenue,
            operating_cost: operatingCost,
            net_profit_margin: netProfitMargin,
          },
          createdBy: userId,
        },
        client
      );

      let rawStops = Array.isArray(bundlePayload.stops) ? bundlePayload.stops : [];
      if (rawStops.length === 0) {
        for (const sh of shipments) {
          rawStops.push({
            stop_type: 'pickup',
            location_name: sh.props?.origin || 'Pickup',
            lat: Number(sh.props?.origin_lat) || 0,
            lng: Number(sh.props?.origin_lng) || 0,
            weight: Number(sh.props?.weight) || 0,
            pallets: Number(sh.props?.pallets) || 0,
            shipment_id: sh.id,
          });
          rawStops.push({
            stop_type: 'delivery',
            location_name: sh.props?.destination || 'Delivery',
            lat: Number(sh.props?.dest_lat) || 0,
            lng: Number(sh.props?.dest_lng) || 0,
            weight: Number(sh.props?.weight) || 0,
            pallets: Number(sh.props?.pallets) || 0,
            shipment_id: sh.id,
          });
        }
      }

      for (let i = 0; i < rawStops.length; i++) {
        const st = rawStops[i];
        const stopRecord = await recordsRepository.createRecord(
          companyId,
          {
            collectionId: stopsColl.id,
            parentRecordId: null,
            props: {
              load: loadRecord.id,
              shipment: st.shipment_id ?? null,
              sequence_index: i + 1,
              stop_type: st.stop_type || (i === 0 ? 'pickup' : 'delivery'),
              location_name: st.location_name || `Stop ${i + 1}`,
              lat: Number(st.lat) || 0,
              lng: Number(st.lng) || 0,
              weight: Number(st.weight) || 0,
              pallets: Number(st.pallets) || 0,
            },
            createdBy: userId,
          },
          client
        );
        createdStopIds.push(stopRecord.id);
      }

      const updatedLoad = await recordsRepository.updateRecord(
        loadRecord.id,
        companyId,
        {
          props: {
            ...loadRecord.props,
            stops: createdStopIds,
          },
        },
        client
      );

      for (const sh of shipments) {
        await recordsRepository.updateRecord(
          sh.id,
          companyId,
          {
            props: {
              ...sh.props,
              load: loadRecord.id,
              status: 'assigned',
            },
          },
          client
        );
      }

      const event = createDurableEventEnvelope({
        eventName: 'dispatch.ltl.consolidated',
        tenantId: companyId,
        actorId: userId,
        objectType: 'ltl_consolidation',
        objectId: loadRecord.id,
        payload: {
          load_id: loadRecord.id,
          shipment_ids: shipmentIds,
          stop_ids: createdStopIds,
          total_revenue: totalRevenue,
          operating_cost: operatingCost,
          net_profit_margin: netProfitMargin,
        },
      });

      outboxRow = await insertDurableEvent(client, event);

      await client.query('COMMIT');

      if (outboxRow) {
        await publishDurableEvent(outboxRow);
      }

      emitToRoom(`company:${companyId}`, 'ltl:bundle_applied', {
        load_id: loadRecord.id,
        shipment_ids: shipmentIds,
      });

      await recordEvent({
        tenantId: companyId,
        actorId: userId,
        verb: 'ltl.bundle.applied',
        objectType: 'ltl_bundle',
        objectId: loadRecord.id,
        payload: {
          load_id: loadRecord.id,
          shipment_count: shipmentIds.length,
          total_revenue: totalRevenue,
          margin: netProfitMargin,
        },
      });

      return {
        load: updatedLoad || loadRecord,
        stop_ids: createdStopIds,
        shipment_ids: shipmentIds,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

export const ltlService = new LtlService();
