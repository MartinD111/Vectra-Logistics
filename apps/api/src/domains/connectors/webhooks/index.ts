import { Router, Request, Response } from 'express';
import { validateAndParseSamsara, NormalizedGeofenceEvent } from './samsara';
import { validateAndParseGeotab } from './geotab';
import { emitToRoom } from '../../../core/realtime/bus';
import { recordsRepository } from '../../records/records.repository';

const router = Router();

export async function handleWebhook(req: Request, res: Response): Promise<void> {
  const provider = req.params.provider?.toLowerCase();
  let event: NormalizedGeofenceEvent | null = null;

  if (provider === 'samsara') {
    event = validateAndParseSamsara(req);
  } else if (provider === 'geotab') {
    event = validateAndParseGeotab(req);
  } else {
    res.status(400).json({ error: 'Unsupported telematics provider' });
    return;
  }

  if (!event) {
    res.status(401).json({ error: 'Invalid webhook payload or signature' });
    return;
  }

  const { companyId, vehicleId, driverId, geofence_status, coordinates, timestamp } = event;
  const targetId = vehicleId || driverId || 'unknown';

  let isManuallyOverridden = false;
  if (req.body?.loadId && companyId) {
    const record = await recordsRepository.findRecord(req.body.loadId, companyId);
    if (record?.props?.manual_override === true) {
      isManuallyOverridden = true;
    }
  } else if (req.body?.manual_override === true) {
    isManuallyOverridden = true;
  }

  const newStatus = isManuallyOverridden
    ? 'manual_override'
    : (geofence_status === 'entered' ? 'arrived' : 'departed');

  if (!isManuallyOverridden) {
    const payload = {
      loadId: req.body?.loadId || `load-${targetId}`,
      vehicleId: targetId,
      driverId,
      status: newStatus,
      coordinates: coordinates || { lat: 45.0, lng: 15.0 },
      timestamp,
      manual_override: false,
    };

    const room = companyId ? `company:${companyId}` : 'company:default';
    emitToRoom(room, 'load.location.updated', payload);
  }

  res.status(200).json({
    success: true,
    status: newStatus,
    manual_override: isManuallyOverridden,
  });
}

router.post('/:provider', handleWebhook);

export default router;
