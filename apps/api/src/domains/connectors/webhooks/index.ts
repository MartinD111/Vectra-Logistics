import { Router, Request, Response } from 'express';
import { AppError } from '../../../core/errors/AppError';
import { asyncHandler } from '../../../core/errors/asyncHandler';
import { withTransaction } from '../../../core/db/transaction';
import { emitToRoom } from '../../../core/realtime/bus';
import { recordsRepository } from '../../records/records.repository';
import {
  claimProviderEventReceipt,
  insertProviderEventIntent,
  verifyProviderConnectionSignature,
  verifyProviderConnectionToken,
  VerifiedProviderConnection,
} from '../../integrations/webhook.service';
import { validateAndParseSamsara, NormalizedGeofenceEvent } from './samsara';
import { validateAndParseGeotabBatch } from './geotab';

const router = Router();
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface VerifiedVehicle {
  id: string;
  license_plate: string;
}

interface GeofenceUpdate {
  event: NormalizedGeofenceEvent;
  vehicle: VerifiedVehicle;
  targetLoadId: string | null;
  newStatus: string;
  stopId: string | null;
  updatedStopStatus: string | null;
}

function parseEvents(req: Request, provider: 'samsara' | 'geotab'): NormalizedGeofenceEvent[] {
  const events = provider === 'samsara'
    ? (() => {
        const event = validateAndParseSamsara(req);
        return event ? [event] : null;
      })()
    : validateAndParseGeotabBatch(req);
  if (!events?.length || events.some((event) => !event.providerEventId.trim())) {
    throw new AppError(401, 'Provider event identity is required');
  }
  return events;
}

async function verifyConnection(req: Request, provider: 'samsara' | 'geotab'): Promise<VerifiedProviderConnection> {
  const connectionId = req.params.connectionId;
  if (!connectionId || !UUID_REGEX.test(connectionId)) {
    throw new AppError(401, 'Invalid webhook authentication');
  }

  if (provider === 'samsara') {
    return verifyProviderConnectionSignature({
      connectionId,
      provider,
      rawBody: (req as Request & { rawBody?: Buffer }).rawBody,
      signatureHeader: req.get('x-samsara-signature'),
    });
  }
  return verifyProviderConnectionToken({
    connectionId,
    provider,
    tokenHeader: req.get('authorization') ?? req.get('x-geotab-signature'),
  });
}

async function handleVerifiedEvents(
  identity: VerifiedProviderConnection,
  req: Request,
  events: NormalizedGeofenceEvent[],
): Promise<GeofenceUpdate[]> {
  return withTransaction(async (client) => {
    const updates: GeofenceUpdate[] = [];

    for (const event of events) {
      await claimProviderEventReceipt(client, identity, event.providerEventId);

      if (!event.vehicleId) {
        throw new AppError(403, 'Provider device is not bound to a vehicle in this company');
      }
      const { rows: vehicleRows } = await client.query<VerifiedVehicle>(
        `SELECT id, license_plate FROM vehicles
         WHERE company_id = $1
           AND (id::text = $2 OR device_imei = $2 OR license_plate = $2)
         ORDER BY CASE WHEN id::text = $2 THEN 0 WHEN device_imei = $2 THEN 1 ELSE 2 END
         LIMIT 1 FOR UPDATE`,
        [identity.tenantId, event.vehicleId],
      );
      const vehicle = vehicleRows[0];
      if (!vehicle) {
        throw new AppError(403, 'Provider device is not bound to a vehicle in this company');
      }

      const requestedLoadId = typeof req.body?.loadId === 'string' ? req.body.loadId : '';
      let loadRecord: { id: string; props: Record<string, unknown> } | null = null;
      if (UUID_REGEX.test(requestedLoadId)) {
        const result = await client.query<{ id: string; props: Record<string, unknown> }>(
          `SELECT id, props FROM collection_records WHERE id = $1 AND company_id = $2 FOR UPDATE`,
          [requestedLoadId, identity.tenantId],
        );
        loadRecord = result.rows[0] ?? null;
      } else {
        const result = await client.query<{ id: string; props: Record<string, unknown> }>(
          `SELECT r.id, r.props FROM collection_records r
           JOIN data_collections c ON r.collection_id = c.id AND r.company_id = c.company_id
           WHERE r.company_id = $1 AND lower(c.name) = 'loads'
             AND (r.props->>'vehicle_id' = $2 OR r.props->>'vehicle_plate' = $3
                  OR r.props->>'tractor_plate' = $3)
             AND r.props->>'status' IN ('assigned', 'dispatched', 'in_transit')
           ORDER BY r.updated_at DESC LIMIT 1 FOR UPDATE OF r`,
          [identity.tenantId, vehicle.id, vehicle.license_plate],
        );
        loadRecord = result.rows[0] ?? null;
      }

      const isManuallyOverridden = loadRecord?.props?.manual_override === true;
      let updatedStop: { id: string | null; status: string | null } = { id: null, status: null };
      let newStatus = isManuallyOverridden
        ? 'manual_override'
        : event.geofence_status === 'entered' ? 'arrived' : 'departed';

      if (!isManuallyOverridden && loadRecord) {
        const props = loadRecord.props;
        const stops = Array.isArray(props.stops)
          ? props.stops.map((stop) => ({ ...(stop as Record<string, unknown>) }))
          : [];
        const stopIndex = event.geofence_status === 'entered'
          ? stops.findIndex((stop) => !stop.status || stop.status === 'pending')
          : stops.findIndex((stop) => stop.status === 'arrived');

        if (stopIndex >= 0) {
          const stop = stops[stopIndex];
          if (stop.manual_override !== true) {
            const stopStatus = event.geofence_status === 'entered'
              ? 'arrived'
              : stopIndex === stops.length - 1 ? 'delivered' : 'departed';
            stop.status = stopStatus;
            stop[event.geofence_status === 'entered' ? 'actual_arrival' : 'actual_departure'] = event.timestamp;
            updatedStop = {
              id: typeof stop.id === 'string' && UUID_REGEX.test(stop.id) ? stop.id : null,
              status: stopStatus,
            };
            if (stopStatus === 'arrived' && props.status === 'dispatched') newStatus = 'in_transit';
            else if (stopStatus === 'delivered') newStatus = 'delivered';

            await recordsRepository.updateRecord(loadRecord.id, identity.tenantId, {
              props: { ...props, stops, status: newStatus },
            }, client);

            if (updatedStop.id) {
              const stopRecord = await client.query<{ props: Record<string, unknown> }>(
                `SELECT props FROM collection_records WHERE id = $1 AND company_id = $2 FOR UPDATE`,
                [updatedStop.id, identity.tenantId],
              );
              if (stopRecord.rows[0]) {
                const stopProps = stopRecord.rows[0].props ?? {};
                await recordsRepository.updateRecord(updatedStop.id, identity.tenantId, {
                  props: {
                    ...stopProps,
                    status: updatedStop.status,
                    ...(event.geofence_status === 'entered'
                      ? { actual_arrival: event.timestamp }
                      : { actual_departure: event.timestamp }),
                  },
                }, client);
              }
            }
          }
        }
      }

      const objectId = loadRecord?.id ?? vehicle.id;
      await insertProviderEventIntent(
        client,
        identity,
        event.providerEventId,
        loadRecord ? 'load' : 'vehicle',
        objectId,
        {
          vehicleId: vehicle.id,
          loadId: loadRecord?.id ?? null,
          geofenceStatus: event.geofence_status,
          status: newStatus,
        },
      );

      updates.push({
        event,
        vehicle,
        targetLoadId: loadRecord?.id ?? null,
        newStatus,
        stopId: updatedStop.id,
        updatedStopStatus: updatedStop.status,
      });
    }

    return updates;
  });
}

export async function handleWebhook(req: Request, res: Response): Promise<void> {
  const provider = req.params.provider?.toLowerCase();
  if (provider !== 'samsara' && provider !== 'geotab') {
    throw new AppError(400, 'Unsupported telematics provider');
  }

  const identity = await verifyConnection(req, provider);
  const events = parseEvents(req, provider);
  const updates = await handleVerifiedEvents(identity, req, events);

  for (const update of updates) {
    const payload = {
      loadId: update.targetLoadId,
      vehicleId: update.vehicle.id,
      driverId: update.event.driverId,
      status: update.newStatus,
      coordinates: update.event.coordinates,
      timestamp: update.event.timestamp,
      manual_override: update.newStatus === 'manual_override',
    };
    emitToRoom(`company:${identity.tenantId}`, 'load.location.updated', payload);
    if (update.stopId && update.updatedStopStatus) {
      emitToRoom(`company:${identity.tenantId}`, 'stop.status.updated', {
        loadId: update.targetLoadId,
        stopId: update.stopId,
        status: update.updatedStopStatus,
        timestamp: update.event.timestamp,
      });
    }
  }

  res.status(200).json({
    success: true,
    recordsProcessed: updates.length,
    updateIds: updates.map((update) => update.targetLoadId).filter(Boolean),
  });
}

// The old connection-less URL remains mounted only as a safe rejection path.
router.post('/:provider', (_req, res) => {
  res.status(401).json({ error: 'Provider connection binding is required' });
});
router.post('/:provider/:connectionId', asyncHandler(handleWebhook));

export default router;
