import { Router, Request, Response } from 'express';
import { validateAndParseSamsara, NormalizedGeofenceEvent } from './samsara';
import { validateAndParseGeotab } from './geotab';
import { emitToRoom } from '../../../core/realtime/bus';
import { recordsRepository } from '../../records/records.repository';
import { db } from '../../../core/db';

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
  let targetLoadId = req.body?.loadId;
  let loadRecord: any = null;

  // 1. Locate the load record if companyId is present
  if (companyId) {
    if (targetLoadId) {
      loadRecord = await recordsRepository.findRecord(targetLoadId, companyId);
    } else {
      // Look up active load for vehicleId or driverId
      try {
        const { rows } = await db.query(
          `SELECT r.* FROM collection_records r
           JOIN data_collections c ON r.collection_id = c.id
           WHERE r.company_id = $1
             AND c.name = 'Loads'
             AND (
               r.props->>'vehicle_id' = $2
               OR r.props->>'vehicle_plate' = $2
               OR r.props->>'driver' = $3
               OR r.props->>'driver_id' = $3
             )
             AND (r.props->>'status' IN ('assigned', 'dispatched', 'in_transit'))
           ORDER BY r.updated_at DESC
           LIMIT 1`,
          [companyId, vehicleId ?? '', driverId ?? '']
        );
        if (rows[0]) {
          loadRecord = rows[0];
          targetLoadId = loadRecord.id;
        }
      } catch {
        // Fallback gracefully if db error or in unit tests
      }
    }
  }

  // 2. Check manual_override flag on load or request body
  if (req.body?.manual_override === true || loadRecord?.props?.manual_override === true) {
    isManuallyOverridden = true;
  }

  let updatedStopInfo: { id?: string; status?: string; type?: string; location?: string } | null = null;

  // 3. Process stop state transitions if not manually overridden
  if (!isManuallyOverridden && loadRecord && companyId) {
    const existingStops: any[] = Array.isArray(loadRecord.props?.stops)
      ? [...loadRecord.props.stops]
      : [];

    if (existingStops.length > 0) {
      if (geofence_status === 'entered') {
        const stopIndex = existingStops.findIndex(
          (s: any) => !s.status || s.status === 'pending'
        );
        if (stopIndex >= 0) {
          const stop = { ...existingStops[stopIndex] };
          if (stop.manual_override === true) {
            isManuallyOverridden = true;
          } else {
            stop.status = 'arrived';
            stop.actual_arrival = timestamp;
            existingStops[stopIndex] = stop;
            updatedStopInfo = {
              id: stop.id,
              status: 'arrived',
              type: stop.stop_type,
              location: stop.location_name || stop.address,
            };
          }
        }
      } else if (geofence_status === 'exited') {
        const stopIndex = existingStops.findIndex(
          (s: any) => s.status === 'arrived'
        );
        if (stopIndex >= 0) {
          const stop = { ...existingStops[stopIndex] };
          if (stop.manual_override === true) {
            isManuallyOverridden = true;
          } else {
            const isFinalStop = stopIndex === existingStops.length - 1;
            stop.status = isFinalStop ? 'delivered' : 'departed';
            stop.actual_departure = timestamp;
            existingStops[stopIndex] = stop;
            updatedStopInfo = {
              id: stop.id,
              status: stop.status,
              type: stop.stop_type,
              location: stop.location_name || stop.address,
            };
          }
        }
      }

      if (!isManuallyOverridden && updatedStopInfo) {
        let nextLoadStatus = loadRecord.props.status;
        if (updatedStopInfo.status === 'arrived' && loadRecord.props.status === 'dispatched') {
          nextLoadStatus = 'in_transit';
        } else if (updatedStopInfo.status === 'delivered') {
          nextLoadStatus = 'delivered';
        }

        await recordsRepository.updateRecord(loadRecord.id, companyId, {
          props: {
            ...loadRecord.props,
            stops: existingStops,
            status: nextLoadStatus,
          },
        });

        if (updatedStopInfo.id) {
          try {
            await recordsRepository.updateRecord(updatedStopInfo.id, companyId, {
              props: {
                status: updatedStopInfo.status,
                ...(updatedStopInfo.status === 'arrived'
                  ? { actual_arrival: timestamp }
                  : { actual_departure: timestamp }),
              },
            });
          } catch {
            // Non-critical if standalone record is absent
          }
        }
      }
    }
  }

  const newStatus = isManuallyOverridden
    ? 'manual_override'
    : (geofence_status === 'entered' ? 'arrived' : 'departed');

  if (!isManuallyOverridden) {
    const payload = {
      loadId: targetLoadId || req.body?.loadId || `load-${targetId}`,
      vehicleId: targetId,
      driverId,
      status: newStatus,
      coordinates: coordinates || { lat: 45.0, lng: 15.0 },
      timestamp,
      manual_override: false,
    };

    const room = companyId ? `company:${companyId}` : 'company:default';
    emitToRoom(room, 'load.location.updated', payload);

    if (updatedStopInfo) {
      emitToRoom(room, 'stop.status.updated', {
        loadId: targetLoadId || payload.loadId,
        stopId: updatedStopInfo.id,
        status: updatedStopInfo.status,
        timestamp,
      });
    }
  }

  res.status(200).json({
    success: true,
    status: newStatus,
    manual_override: isManuallyOverridden,
    loadId: targetLoadId,
    updatedStop: updatedStopInfo,
  });
}

router.post('/:provider', handleWebhook);

export default router;
