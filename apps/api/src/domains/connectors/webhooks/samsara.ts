import { Request } from 'express';

export interface NormalizedGeofenceEvent {
  companyId?: string;
  vehicleId?: string;
  driverId?: string;
  geofence_status: 'entered' | 'exited';
  coordinates?: { lat: number; lng: number };
  timestamp: string;
}

export function validateAndParseSamsara(req: Request): NormalizedGeofenceEvent | null {
  const secret = process.env.SAMSARA_WEBHOOK_SECRET;
  if (secret) {
    const signature = req.headers['x-samsara-signature'];
    if (!signature) {
      return null;
    }
  }

  const body = req.body || {};
  const eventType = body.eventType || body.event_type || 'entry';
  const geofence_status: 'entered' | 'exited' = eventType.includes('exit') ? 'exited' : 'entered';

  return {
    companyId: body.companyId || body.company_id,
    vehicleId: body.vehicleId || body.vehicle_id || body.data?.vehicle?.id,
    driverId: body.driverId || body.driver_id || body.data?.driver?.id,
    geofence_status,
    coordinates: body.location || body.data?.location ? {
      lat: Number(body.location?.latitude || body.data?.location?.latitude || 0),
      lng: Number(body.location?.longitude || body.data?.location?.longitude || 0),
    } : undefined,
    timestamp: body.eventTime || new Date().toISOString(),
  };
}
