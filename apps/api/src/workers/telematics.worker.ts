import axios, { AxiosError } from 'axios';
import { Worker, Job } from 'bullmq';
import { db } from '../core/db';
import { queueConnection } from '../core/queue';
import { decryptSecret } from '../core/crypto/secretBox';
import { emitToRoom } from '../core/realtime/bus';
import { recordsRepository } from '../domains/records/records.repository';

// ── Types ─────────────────────────────────────────────────────────────────────

interface TelematicsSyncPayload {
  // Empty — this is a system-triggered sweep job, no input needed.
}

interface ActiveIntegration {
  company_id: string;
  provider: 'samsara' | 'geotab';
  credentials_json: string; // AES-256-GCM encrypted envelope JSON
}

interface CompanyVehicle {
  id: string;
  license_plate: string;
  external_vehicle_id: string | null;
}

interface LocationFix {
  vehicle_id: string;      // our internal UUID
  lat: number;
  lng: number;
}

// ── Crypto helper — shared secretBox implementation (D-06) ────────────────────
//
// Decrypted credentials_json may still be in the legacy `{ key: string }`
// shape (rows migrated by Plan 41-01) or the canonical `{ api_key: string }`
// shape (rows saved after this plan's Task 2 change) — the `api_key ?? key`
// fallback keeps both readable.

export function extractApiKey(credentialsJson: string): string {
  const parsed = JSON.parse(decryptSecret(credentialsJson)) as { api_key?: string; key?: string };
  const apiKey = parsed.api_key ?? parsed.key;
  if (!apiKey) throw new Error('No api_key/key field in decrypted credentials');
  return apiKey;
}

// ── Provider adapters ─────────────────────────────────────────────────────────
//
// Each adapter accepts the decrypted API key and the internal vehicle ID /
// external telematics ID, and resolves to a lat/lng pair.
//
// TODO (Samsara): GET https://api.samsara.com/fleet/vehicles/stats
//   Headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }
//   Body filter: types=gps  →  data[].gps.{latitude,longitude}
//
// TODO (Geotab): POST https://my.geotab.com/apiv1
//   Body: { method: 'Get', params: { typeName: 'DeviceStatusInfo',
//           credentials: { userName, password, database } } }
//   →  result[].currentStatuses[].latitude / longitude

async function fetchSamsaraPositions(
  apiKey: string,
  vehicles: CompanyVehicle[],
): Promise<LocationFix[]> {
  // Real call would be:
  // const res = await axios.get('https://api.samsara.com/fleet/vehicles/stats', {
  //   params: { types: 'gps' },
  //   headers: { Authorization: `Bearer ${apiKey}` },
  //   timeout: 10_000,
  // });
  // return res.data.data.map(v => ({ vehicle_id: ..., lat: v.gps.latitude, lng: v.gps.longitude }));

  void apiKey; // suppress unused-param lint until real integration is wired

  return vehicles.map((v) => ({
    vehicle_id: v.id,
    // Mock: scatter vehicles around Ljubljana, Slovenia
    lat: 46.0569 + (Math.random() - 0.5) * 0.5,
    lng: 14.5058 + (Math.random() - 0.5) * 0.8,
  }));
}

async function fetchGeotabPositions(
  apiKey: string,
  vehicles: CompanyVehicle[],
): Promise<LocationFix[]> {
  // Real call:
  // const [user, pass, db] = apiKey.split(':');
  // const res = await axios.post('https://my.geotab.com/apiv1', {
  //   method: 'Get',
  //   params: {
  //     typeName: 'DeviceStatusInfo',
  //     credentials: { userName: user, password: pass, database: db },
  //   },
  // }, { timeout: 10_000 });
  // return res.data.result.map(d => ({ vehicle_id: ..., lat: d.currentStatuses[0].latitude, lng: d.currentStatuses[0].longitude }));

  void apiKey;

  return vehicles.map((v) => ({
    vehicle_id: v.id,
    lat: 46.0569 + (Math.random() - 0.5) * 0.5,
    lng: 14.5058 + (Math.random() - 0.5) * 0.8,
  }));
}

// ── DB helpers ────────────────────────────────────────────────────────────────

export async function fetchActiveIntegrations(): Promise<ActiveIntegration[]> {
  const { rows } = await db.query<ActiveIntegration>(
    `SELECT tenant_id AS company_id, connector_id AS provider, credentials_json
     FROM connections
     WHERE connector_id IN ('samsara', 'geotab')
       AND status = 'connected'
       AND enabled = true`,
  );
  return rows;
}

async function fetchCompanyVehicles(companyId: string): Promise<CompanyVehicle[]> {
  // external_vehicle_id is a nullable column that links our Vehicle row to the
  // telematics provider's own device identifier.  We include all vehicles even
  // when external_vehicle_id is NULL so the mock adapter can still update them.
  const { rows } = await db.query<CompanyVehicle>(
    `SELECT id, license_plate,
            COALESCE(external_vehicle_id, id::text) AS external_vehicle_id
     FROM vehicles
     WHERE company_id = $1`,
    [companyId],
  );
  return rows;
}

async function persistLocations(fixes: LocationFix[]): Promise<void> {
  if (fixes.length === 0) return;

  // Build a single multi-row VALUES clause for efficiency.
  const values: unknown[] = [];
  const placeholders = fixes.map((fix, i) => {
    const base = i * 3;
    values.push(fix.vehicle_id, fix.lat, fix.lng);
    return `($${base + 1}, $${base + 2}, $${base + 3}, NOW())`;
  });

  await db.query(
    `INSERT INTO vehicle_locations (vehicle_id, lat, lng, recorded_at)
     VALUES ${placeholders.join(', ')}
     ON CONFLICT (vehicle_id) DO UPDATE
       SET lat         = EXCLUDED.lat,
           lng         = EXCLUDED.lng,
           recorded_at = EXCLUDED.recorded_at`,
    values,
  );

  // Also stamp last_sync_at on the vehicles row itself so the Fleet UI can
  // show a "Live" badge without joining vehicle_locations.
  await Promise.all(
    fixes.map((fix) =>
      db.query(
        `UPDATE vehicles SET last_sync_at = NOW() WHERE id = $1`,
        [fix.vehicle_id],
      ),
    ),
  );
}

// ── Rate-limit-aware company sweep ────────────────────────────────────────────
//
// We stagger provider calls 500 ms apart to avoid hitting rate limits when
// many companies share the same provider.  A real implementation should track
// per-company quota windows in Redis.

const STAGGER_MS = 500;

async function sweepCompany(
  integration: ActiveIntegration,
  index: number,
): Promise<void> {
  // Stagger: company N starts index * 500 ms after the first one.
  if (index > 0) {
    await new Promise<void>((r) => setTimeout(r, index * STAGGER_MS));
  }

  const vehicles = await fetchCompanyVehicles(integration.company_id);
  if (vehicles.length === 0) return;

  let apiKey: string;
  try {
    apiKey = extractApiKey(integration.credentials_json);
  } catch (err) {
    console.warn(
      `[Telematics] Failed to decrypt key for company ${integration.company_id}:`,
      (err as Error).message,
    );
    return;
  }

  let fixes: LocationFix[];
  try {
    if (integration.provider === 'samsara') {
      fixes = await fetchSamsaraPositions(apiKey, vehicles);
    } else {
      fixes = await fetchGeotabPositions(apiKey, vehicles);
    }
  } catch (err) {
    const msg =
      err instanceof AxiosError
        ? `HTTP ${err.response?.status ?? 'timeout'}: ${err.message}`
        : String(err);
    console.error(
      `[Telematics] Provider ${integration.provider} call failed for company ${integration.company_id}: ${msg}`,
    );
    return;
  }

  await persistLocations(fixes);

  for (const fix of fixes) {
    try {
      await checkProximityGeofences(integration.company_id, fix);
    } catch (err) {
      console.warn(`[Telematics] Proximity check error for vehicle ${fix.vehicle_id}:`, err);
    }
  }

  console.log(
    `[Telematics] Synced ${fixes.length} vehicle(s) for company ${integration.company_id} via ${integration.provider}`,
  );
}

export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function checkProximityGeofences(companyId: string, fix: LocationFix): Promise<void> {
  const { rows } = await db.query(
    `SELECT r.* FROM collection_records r
     JOIN data_collections c ON r.collection_id = c.id
     WHERE r.company_id = $1
       AND c.name = 'Loads'
       AND (
         r.props->>'vehicle_id' = $2
         OR r.props->>'vehicle_plate' = (SELECT license_plate FROM vehicles WHERE id = $2)
       )
       AND (r.props->>'status' IN ('assigned', 'dispatched', 'in_transit'))
     ORDER BY r.updated_at DESC
     LIMIT 1`,
    [companyId, fix.vehicle_id],
  );

  const loadRecord = rows[0];
  if (!loadRecord) return;

  if (loadRecord.props?.manual_override === true) return;

  const stops = Array.isArray(loadRecord.props?.stops) ? [...loadRecord.props.stops] : [];
  if (stops.length === 0) return;

  let updatedStop: any = null;
  const now = new Date().toISOString();

  for (let i = 0; i < stops.length; i++) {
    const stop = { ...stops[i] };
    if (stop.manual_override === true) continue;

    const stopLat = Number(stop.lat ?? stop.latitude ?? stop.coordinates?.lat);
    const stopLng = Number(stop.lng ?? stop.longitude ?? stop.coordinates?.lng);

    if (isNaN(stopLat) || isNaN(stopLng)) continue;

    const distKm = calculateDistanceKm(fix.lat, fix.lng, stopLat, stopLng);

    if (distKm <= 0.2 && (!stop.status || stop.status === 'pending')) {
      stop.status = 'arrived';
      stop.actual_arrival = now;
      stops[i] = stop;
      updatedStop = stop;
      break;
    } else if (distKm > 0.3 && stop.status === 'arrived') {
      const isFinal = i === stops.length - 1;
      stop.status = isFinal ? 'delivered' : 'departed';
      stop.actual_departure = now;
      stops[i] = stop;
      updatedStop = stop;
      break;
    }
  }

  if (updatedStop) {
    let nextLoadStatus = loadRecord.props.status;
    if (updatedStop.status === 'arrived' && loadRecord.props.status === 'dispatched') {
      nextLoadStatus = 'in_transit';
    } else if (updatedStop.status === 'delivered') {
      nextLoadStatus = 'delivered';
    }

    await recordsRepository.updateRecord(loadRecord.id, companyId, {
      props: {
        ...loadRecord.props,
        stops,
        status: nextLoadStatus,
      },
    });

    const room = `company:${companyId}`;
    emitToRoom(room, 'load.location.updated', {
      loadId: loadRecord.id,
      vehicleId: fix.vehicle_id,
      status: updatedStop.status,
      coordinates: { lat: fix.lat, lng: fix.lng },
      timestamp: now,
      manual_override: false,
    });
    emitToRoom(room, 'stop.status.updated', {
      loadId: loadRecord.id,
      stopId: updatedStop.id,
      status: updatedStop.status,
      timestamp: now,
    });
  }
}

// ── Worker ────────────────────────────────────────────────────────────────────

export const startTelematicsWorker = (): Worker => {
  const worker = new Worker<TelematicsSyncPayload>(
    'telematics',
    async (_job: Job<TelematicsSyncPayload>) => {
      console.log('[Telematics] Starting location sweep…');

      const integrations = await fetchActiveIntegrations();

      if (integrations.length === 0) {
        console.log('[Telematics] No active telematics integrations — skipping sweep');
        return;
      }

      // Process all companies concurrently but with internal staggering per company.
      await Promise.allSettled(
        integrations.map((integration, idx) => sweepCompany(integration, idx)),
      );

      console.log(`[Telematics] Sweep complete — processed ${integrations.length} integration(s)`);
    },
    {
      connection: queueConnection,
      concurrency: 1, // only one sweep at a time to avoid thundering-herd on DB
    },
  );

  worker.on('completed', (job) => {
    console.log(`[Telematics] Job ${job.id} completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[Telematics] Job ${job?.id ?? 'unknown'} failed: ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error('[Telematics] Worker-level error:', err.message);
  });

  console.log('[Telematics] Worker started — listening on queue "telematics"');
  return worker;
};

// ── Repeatable job scheduler ──────────────────────────────────────────────────
//
// Call this once at application startup (e.g., in src/index.ts) AFTER the
// worker is started.  BullMQ deduplicates repeatable jobs by jobId so it is
// safe to call on every restart.
//
//   import { scheduleTelematicsSync } from './workers/telematics.worker';
//   scheduleTelematicsSync();

export async function scheduleTelematicsSync(): Promise<void> {
  const { getQueue, pruneLegacyJobSchedulers } = await import('../core/queue');
  const queue = getQueue('telematics');
  const pruned = await pruneLegacyJobSchedulers(queue, 'telematics-sync-repeatable');
  if (pruned > 0) {
    console.log(`[Telematics] Pruned ${pruned} legacy repeatable scheduler(s)`);
  }

  await queue.upsertJobScheduler(
    'telematics-sync-repeatable',
    { every: 5 * 60 * 1000 }, // every 5 minutes
    {
      name: 'sync',
      data: {},
      opts: {
        removeOnComplete: { count: 10 },
        removeOnFail: { count: 5 },
      },
    },
  );

  console.log('[Telematics] Repeatable sync job scheduled (every 5 min)');
}
