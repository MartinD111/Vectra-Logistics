import { Request } from 'express';
import { NormalizedGeofenceEvent } from './samsara';

function parseGeotabRecord(input: unknown): NormalizedGeofenceEvent | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const providerEventId = typeof record.id === 'string' ? record.id.trim() : '';
  if (!providerEventId) return null;
  const status = record.status || record.eventType || record.geofence_status;
  if (typeof status !== 'string' || !status) return null;
  const geofence_status: 'entered' | 'exited' = String(status).toLowerCase().includes('exit') || String(status).toLowerCase().includes('leave') ? 'exited' : 'entered';
  const device = record.device && typeof record.device === 'object'
    ? record.device as Record<string, unknown>
    : null;
  const driver = record.driver && typeof record.driver === 'object'
    ? record.driver as Record<string, unknown>
    : null;
  const latitude = record.latitude;
  const longitude = record.longitude;

  return {
    providerEventId,
    vehicleId: String(record.deviceId || record.vehicleId || device?.id || '') || undefined,
    driverId: String(record.driverId || driver?.id || '') || undefined,
    geofence_status,
    coordinates: latitude !== undefined && longitude !== undefined ? {
      lat: Number(latitude),
      lng: Number(longitude),
    } : undefined,
    timestamp: typeof record.dateTime === 'string' ? record.dateTime : new Date().toISOString(),
  };
}

export function validateAndParseGeotab(req: Request): NormalizedGeofenceEvent | null {
  const body = req.body || {};
  return parseGeotabRecord(Array.isArray(body.results) ? body.results[0] : body);
}

/** Parse every Geotab mutating record so replay protection covers the full batch. */
export function validateAndParseGeotabBatch(req: Request): NormalizedGeofenceEvent[] | null {
  const body = req.body || {};
  if (!Array.isArray(body.results)) {
    const single = validateAndParseGeotab(req);
    return single ? [single] : null;
  }
  if (body.results.length === 0) return null;
  const events = body.results.map(parseGeotabRecord);
  return events.every((event: NormalizedGeofenceEvent | null) => event !== null)
    ? events as NormalizedGeofenceEvent[]
    : null;
}
