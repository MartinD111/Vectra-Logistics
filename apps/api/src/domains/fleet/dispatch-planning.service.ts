import type { PoolClient } from 'pg';
import { z } from 'zod';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import { recordsRepository } from '../records/records.repository';
import type { CollectionRecordRow } from '../records/records.types';
import { invalidateCandidatePool } from '../ltl/ltl.service';
import { assertLoadCredit, relationIds } from './dispatch-credit.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';

export const CreateDispatchStopSchema = z.object({
  location_name: z.string().trim().min(1).max(200),
  address: z.string().trim().max(500).default(''),
  stop_type: z.enum(['pickup', 'delivery', 'relay']),
  eta: z.string().datetime({ offset: true }).nullable().optional(),
});

async function editableLoad(client: PoolClient, companyId: string, loadId: string): Promise<CollectionRecordRow> {
  const load = await dispatchPlanningRepository.lockRecord(client, companyId, loadId, 'loads');
  if (!load) throw new AppError(404, 'Load not found');
  if (!['draft', 'assigned'].includes(String(load.props.status || 'draft'))) {
    throw new AppError(409, 'Return the load to draft or assigned before changing its route');
  }
  return load;
}

async function editLoad<T>(companyId: string, loadId: string, actorId: string | null, action: string,
  edit: (client: PoolClient, load: CollectionRecordRow) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const load = await editableLoad(client, companyId, loadId);
    const result = await edit(client, load);
    await insertDurableEvent(client, createDurableEventEnvelope({
      eventName: 'dispatch.load.updated', tenantId: companyId, actorId,
      objectType: 'load', objectId: loadId, payload: { load_id: loadId, action },
    }));
    await client.query('COMMIT');
    invalidateCandidatePool(companyId, `dispatch ${action}`);
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function saveStops(client: PoolClient, companyId: string, load: CollectionRecordRow, stops: CollectionRecordRow[]) {
  for (let i = 0; i < stops.length; i++) {
    await recordsRepository.updateRecord(stops[i].id, companyId, {
      props: { ...stops[i].props, load: load.id, sequence_index: i + 1 },
    }, client);
  }
  await recordsRepository.updateRecord(load.id, companyId, {
    props: { ...load.props, stops: stops.map((stop) => stop.id) },
  }, client);
}

function orderedStops(stops: CollectionRecordRow[]): CollectionRecordRow[] {
  return stops.sort((a, b) => Number(a.props.sequence_index ?? 0) - Number(b.props.sequence_index ?? 0));
}

export const dispatchPlanningService = {
  async attachShipment(companyId: string, loadId: string, shipmentId: string, actorId: string | null = null) {
    return editLoad(companyId, loadId, actorId, 'shipment.attached', async (client, load) => {
      const shipment = await dispatchPlanningRepository.lockRecord(client, companyId, shipmentId, 'shipments');
      if (!shipment) throw new AppError(404, 'Shipment not found');
      const currentLoads = relationIds(shipment.props.load);
      if (currentLoads.some((id) => id !== loadId)) throw new AppError(409, 'Shipment already belongs to another load');
      if (!['draft', 'assigned'].includes(String(shipment.props.status || 'draft'))) throw new AppError(409, 'Shipment can no longer be attached');
      const shipments = await dispatchPlanningRepository.relatedRecords(client, companyId, loadId, relationIds(load.props.shipments), 'shipments');
      if (!shipments.some((item) => item.id === shipmentId)) shipments.push(shipment);
      const props = { ...load.props, shipments: shipments.map((item) => item.id) };
      await assertLoadCredit(companyId, props, {
        extraShipments: shipments,
        requireClient: load.props.status === 'assigned',
        client,
      });
      await recordsRepository.updateRecord(shipmentId, companyId, { props: { ...shipment.props, load: loadId, status: 'assigned' } }, client);
      return recordsRepository.updateRecord(loadId, companyId, { props }, client);
    });
  },
  async detachShipment(companyId: string, loadId: string, shipmentId: string, actorId: string | null = null) {
    return editLoad(companyId, loadId, actorId, 'shipment.detached', async (client, load) => {
      const shipment = await dispatchPlanningRepository.lockRecord(client, companyId, shipmentId, 'shipments');
      if (!shipment) throw new AppError(404, 'Shipment not found');
      const linkedLoads = relationIds(shipment.props.load);
      if (linkedLoads.some((id) => id !== loadId) || (!linkedLoads.includes(loadId) && !relationIds(load.props.shipments).includes(shipmentId))) {
        throw new AppError(409, 'Shipment does not belong to this load');
      }
      const shipments = await dispatchPlanningRepository.relatedRecords(client, companyId, loadId, relationIds(load.props.shipments), 'shipments');
      await recordsRepository.updateRecord(shipmentId, companyId, { props: { ...shipment.props, load: null, status: 'draft' } }, client);
      return recordsRepository.updateRecord(loadId, companyId, {
        props: { ...load.props, shipments: shipments.filter((item) => item.id !== shipmentId).map((item) => item.id) },
      }, client);
    });
  },
  async addStop(companyId: string, loadId: string, body: unknown, actorId: string | null = null) {
    const parsed = CreateDispatchStopSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    return editLoad(companyId, loadId, actorId, 'stop.created', async (client, load) => {
      const collectionId = await dispatchPlanningRepository.findCollectionId(client, companyId, 'stops');
      if (!collectionId) throw new AppError(404, 'Stops collection not found');
      const stops = orderedStops(await dispatchPlanningRepository.relatedRecords(client, companyId, loadId, relationIds(load.props.stops), 'stops'));
      const stop = await recordsRepository.createRecord(companyId, {
        collectionId, parentRecordId: null, createdBy: actorId,
        props: { ...parsed.data, load: loadId, sequence_index: stops.length + 1, status: 'pending', manual_override: false },
      }, client);
      await saveStops(client, companyId, load, [...stops, stop]);
      return stop;
    });
  },
  async deleteStop(companyId: string, loadId: string, stopId: string, actorId: string | null = null) {
    return editLoad(companyId, loadId, actorId, 'stop.deleted', async (client, load) => {
      const stops = orderedStops(await dispatchPlanningRepository.relatedRecords(client, companyId, loadId, relationIds(load.props.stops), 'stops'));
      const stop = stops.find((item) => item.id === stopId);
      if (!stop || relationIds(stop.props.load).some((id) => id !== loadId)) throw new AppError(404, 'Stop not found on this load');
      await recordsRepository.deleteRecord(stopId, companyId, client);
      await saveStops(client, companyId, load, stops.filter((item) => item.id !== stopId));
      return { success: true };
    });
  },
  async reorderStops(companyId: string, loadId: string, stopIds: string[], actorId: string | null = null) {
    if (!Array.isArray(stopIds) || !stopIds.every((id) => typeof id === 'string') || new Set(stopIds).size !== stopIds.length) {
      throw new AppError(400, 'stop_ids must contain each stop exactly once');
    }
    return editLoad(companyId, loadId, actorId, 'stops.reordered', async (client, load) => {
      const stops = await dispatchPlanningRepository.relatedRecords(client, companyId, loadId, relationIds(load.props.stops), 'stops');
      if (stops.length !== stopIds.length || stopIds.some((id) => !stops.some((stop) => stop.id === id)) || stops.some((stop) => relationIds(stop.props.load).some((id) => id !== loadId))) {
        throw new AppError(400, 'stop_ids must contain all and only the stops belonging to this load');
      }
      await saveStops(client, companyId, load, stopIds.map((id) => stops.find((stop) => stop.id === id)!));
      return { success: true, load_id: loadId, reordered_count: stopIds.length, stop_ids: stopIds };
    });
  },
};
