import { Request } from 'express';
import { NormalizedGeofenceEvent } from './samsara';

export function validateAndParseGeotab(req: Request): NormalizedGeofenceEvent | null {
  const secret = process.env.GEOTAB_WEBHOOK_SECRET;
  if (secret) {
    const signature = req.headers['x-geotab-signature'] || req.headers['authorization'];
    if (!signature) {
      return null;
    }
  }

  const body = req.body || {};
  const status = body.status || body.eventType || 'enter';
  const geofence_status: 'entered' | 'exited' = String(status).toLowerCase().includes('exit') || String(status).toLowerCase().includes('leave') ? 'exited' : 'entered';

  return {
    companyId: body.companyId || body.company_id,
    vehicleId: body.deviceId || body.vehicleId || body.device?.id,
    driverId: body.driverId || body.driver?.id,
    geofence_status,
    coordinates: body.latitude && body.longitude ? {
      lat: Number(body.latitude),
      lng: Number(body.longitude),
    } : undefined,
    timestamp: body.dateTime || new Date().toISOString(),
  };
}
