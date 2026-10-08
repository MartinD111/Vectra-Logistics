import { Request } from 'express';

export interface NormalizedGeofenceEvent {
  providerEventId: string;
  vehicleId?: string;
  driverId?: string;
  geofence_status: 'entered' | 'exited';
  coordinates?: { lat: number; lng: number };
  timestamp: string;
}

export function validateAndParseSamsara(req: Request): NormalizedGeofenceEvent | null {
  const body = req.body || {};
  const providerEventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
  if (!providerEventId) return null;
  const eventType = typeof body.eventType === 'string'
    ? body.eventType
    : typeof body.event_type === 'string' ? body.event_type : 'entry';
  const geofence_status: 'entered' | 'exited' = eventType.includes('exit') ? 'exited' : 'entered';
  const gps = body.data?.object?.gps ?? body.data?.location ?? body.location;
  const latitude = gps?.latitude;
  const longitude = gps?.longitude;

  return {
    providerEventId,
    vehicleId: body.vehicleId || body.vehicle_id || body.data?.object?.id || body.data?.vehicle?.id,
    driverId: body.driverId || body.driver_id || body.data?.driver?.id,
    geofence_status,
    coordinates: latitude !== undefined && longitude !== undefined ? {
      lat: Number(latitude),
      lng: Number(longitude),
    } : undefined,
    timestamp: body.eventTime || new Date().toISOString(),
  };
}
