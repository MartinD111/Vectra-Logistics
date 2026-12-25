import crypto from 'crypto';
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import { recordsRepository } from '../records/records.repository';
import { invoicingService } from '../billing/invoicing.service';
import { assertLoadCredit, loadCreditAmount, relationIds, CREDIT_ACTIVE_STATUSES } from './dispatch-credit.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';
import {
  LoadLifecycleStatus,
  StopStatus,
  VALID_LOAD_TRANSITIONS,
  StopRecordProps,
  LoadRecordProps,
  DispatchExceptionPayload,
  WebhookSubscription,
  WebhookDeliveryLog,
} from './dispatch.types';
import {
  AssignEquipmentDto,
  ReportExceptionDto,
  CreateWebhookSubscriptionDto,
  UpdateWebhookSubscriptionDto,
} from './dto/dispatch.dto';

export class DispatchService {
  async reorderStops(companyId: string, loadId: string, stopIdsInOrder: string[]) {
    if (!Array.isArray(stopIdsInOrder) || stopIdsInOrder.length === 0) {
      throw new AppError(400, 'stop_ids must be a non-empty array of IDs');
    }

    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    // Update sequence_index on each stop record
    for (let i = 0; i < stopIdsInOrder.length; i++) {
      const stopId = stopIdsInOrder[i];
      const stop = await recordsRepository.findRecord(stopId, companyId);
      if (!stop) {
        throw new AppError(404, `Stop ${stopId} not found`);
      }
      const existingProps = (stop.props as StopRecordProps) || {};
      await recordsRepository.updateRecord(stopId, companyId, {
        props: {
          ...existingProps,
          sequence_index: i + 1,
          load: loadId,
        },
      });
    }

    // Also update the load's stops property array
    const existingLoadProps = (load.props as LoadRecordProps) || {};
    await recordsRepository.updateRecord(loadId, companyId, {
      props: {
        ...existingLoadProps,
        stops: stopIdsInOrder,
      },
    });

    return {
      success: true,
      load_id: loadId,
      reordered_count: stopIdsInOrder.length,
      stop_ids: stopIdsInOrder,
    };
  }

  async updateStopStatus(
    companyId: string,
    stopId: string,
    status: StopStatus,
    manualOverride: boolean = true,
  ) {
    const validStatuses: StopStatus[] = ['pending', 'arrived', 'departed', 'completed', 'suggested_arrival', 'suggested_departure'];
    if (!validStatuses.includes(status)) {
      throw new AppError(400, `Invalid stop status: ${status}. Must be one of: ${validStatuses.join(', ')}`);
    }

    const stop = await recordsRepository.findRecord(stopId, companyId);
    if (!stop) {
      throw new AppError(404, `Stop ${stopId} not found`);
    }

    const existingProps = (stop.props as StopRecordProps) || {};
    const updated = await recordsRepository.updateRecord(stopId, companyId, {
      props: {
        ...existingProps,
        status,
        manual_override: manualOverride,
        status_updated_at: new Date().toISOString(),
      },
    });

    return updated;
  }

  async assignEquipmentAndDriver(
    companyId: string,
    loadId: string,
    dto: AssignEquipmentDto,
    actorId?: string | null,
  ) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const load = await dispatchPlanningRepository.lockRecord(client, companyId, loadId, 'loads');
      if (!load) throw new AppError(404, 'Load not found');

      const existingProps = (load.props as LoadRecordProps) || {};
      if (existingProps.status && !['draft', 'assigned'].includes(existingProps.status)) {
        throw new AppError(409, 'Only draft or assigned loads can be assigned equipment');
      }
      const clientId = dto.client_id || relationIds(existingProps.client)[0];
      // Quick Assign sends zero for a blank amount. Check the same rate that
      // survives the update, including legacy numeric strings and offered rates.
      const agreedRate = dto.agreed_rate == null || dto.agreed_rate === 0
        ? existingProps.agreed_rate
        : dto.agreed_rate;
      const assignment = { ...existingProps, client: clientId, agreed_rate: agreedRate };

      await assertLoadCredit(companyId, assignment, { requireClient: true, client });

      const assignedAt = new Date().toISOString();
      const updatedProps: LoadRecordProps = {
        ...assignment,
        status: 'assigned',
        carrier: dto.carrier_name !== undefined ? (dto.carrier_name || undefined) : existingProps.carrier,
        carrier_email: dto.carrier_email !== undefined ? (dto.carrier_email || undefined) : existingProps.carrier_email,
        driver: dto.driver_name !== undefined ? (dto.driver_name || undefined) : existingProps.driver,
        driver_email: dto.driver_email !== undefined ? (dto.driver_email || undefined) : existingProps.driver_email,
        tractor_plate: dto.tractor_plate !== undefined ? (dto.tractor_plate || undefined) : existingProps.tractor_plate,
        trailer_plate: dto.trailer_plate !== undefined ? (dto.trailer_plate || undefined) : existingProps.trailer_plate,
        vehicle_plate: dto.tractor_plate || existingProps.tractor_plate || existingProps.vehicle_plate,
        assigned_at: assignedAt,
        assigned_by: actorId ?? existingProps.assigned_by,
        status_updated_at: assignedAt,
      };

      const updated = await recordsRepository.updateRecord(loadId, companyId, { props: updatedProps }, client);
      if (!updated) throw new AppError(404, 'Load not found');
      const envelope = createDurableEventEnvelope({
        eventName: 'dispatch.load.assigned',
        tenantId: companyId,
        actorId: actorId ?? null,
        objectType: 'load',
        objectId: loadId,
        payload: {
          load_id: loadId,
          load_number: existingProps.load_number || loadId,
          carrier_name: updatedProps.carrier ?? null,
          carrier_email: updatedProps.carrier_email ?? null,
          driver_name: updatedProps.driver ?? null,
          driver_email: updatedProps.driver_email ?? null,
          tractor_plate: updatedProps.tractor_plate ?? null,
          trailer_plate: updatedProps.trailer_plate ?? null,
          client_id: clientId ?? null,
          agreed_rate: loadCreditAmount(updatedProps),
          assigned_at: assignedAt,
          assigned_by: actorId ?? null,
        },
      });
      await insertDurableEvent(client, envelope);
      await client.query('COMMIT');
      return { load: updated, event: envelope };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async transitionLoadStatus(
    companyId: string,
    loadId: string,
    nextStatus: LoadLifecycleStatus,
    note?: string,
    actorId?: string | null,
  ) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const load = await dispatchPlanningRepository.lockRecord(client, companyId, loadId, 'loads');
      if (!load) throw new AppError(404, 'Load not found');

      const existingProps = (load.props as LoadRecordProps) || {};
      const currentStatus: LoadLifecycleStatus = existingProps.status || 'draft';
      if (currentStatus === nextStatus) {
        await client.query('COMMIT');
        return load;
      }

      const allowedNext = VALID_LOAD_TRANSITIONS[currentStatus] || [];
      if (!allowedNext.includes(nextStatus)) {
        throw new AppError(
          400,
          `Invalid status transition from '${currentStatus}' to '${nextStatus}'. Allowed transitions: ${allowedNext.join(', ') || 'none'}`,
        );
      }

      if (CREDIT_ACTIVE_STATUSES.has(nextStatus)) {
        await assertLoadCredit(companyId, existingProps, { requireClient: true, client });
      }

      const timestamp = new Date().toISOString();
      const updatedProps: LoadRecordProps = {
        ...existingProps,
        status: nextStatus,
        status_updated_at: timestamp,
        status_note: note || existingProps.status_note,
      };

      let envelope: ReturnType<typeof createDurableEventEnvelope<Record<string, unknown>>> | null = null;
      if (nextStatus === 'dispatched') {
        updatedProps.dispatched_at = timestamp;
        envelope = createDurableEventEnvelope({
          eventName: 'dispatch.load.dispatched',
          tenantId: companyId,
          actorId: actorId ?? null,
          objectType: 'load',
          objectId: loadId,
          payload: {
            load_id: loadId,
            load_number: existingProps.load_number || loadId,
            carrier_name: existingProps.carrier ?? null,
            carrier_email: existingProps.carrier_email ?? null,
            driver_name: existingProps.driver ?? null,
            driver_email: existingProps.driver_email ?? null,
            tractor_plate: existingProps.tractor_plate ?? null,
            trailer_plate: existingProps.trailer_plate ?? null,
            dispatched_at: timestamp,
            note: note ?? null,
          },
        });
      } else if (nextStatus === 'delivered' || nextStatus === 'completed') {
        updatedProps.completed_at = timestamp;
        envelope = createDurableEventEnvelope({
          eventName: 'dispatch.load.completed',
          tenantId: companyId,
          actorId: actorId ?? null,
          objectType: 'load',
          objectId: loadId,
          payload: {
            load_id: loadId,
            load_number: existingProps.load_number || loadId,
            carrier_name: existingProps.carrier ?? null,
            driver_name: existingProps.driver ?? null,
            completed_at: timestamp,
            status: nextStatus,
            note: note ?? null,
            invoice_number: (existingProps.invoice_number as string) ?? null,
          },
        });
      }

      const updated = await recordsRepository.updateRecord(loadId, companyId, { props: updatedProps }, client);
      if (!updated) throw new AppError(404, 'Load not found');
      if (envelope) {
        await insertDurableEvent(client, envelope);
      }
      await client.query('COMMIT');
      return updated;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async reportException(
    companyId: string,
    loadId: string,
    dto: ReportExceptionDto,
    actorId?: string | null,
  ) {
    const load = await recordsRepository.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const existingProps = (load.props as LoadRecordProps) || {};
    const timestamp = new Date().toISOString();

    const exceptionPayload: DispatchExceptionPayload = {
      load_id: loadId,
      load_number: (existingProps.load_number as string) || loadId,
      exception_type: dto.exception_type,
      severity: dto.severity,
      description: dto.description,
      location: dto.location || undefined,
      timestamp,
      reported_by: actorId || undefined,
    };

    const envelope = createDurableEventEnvelope({
      eventName: 'dispatch.exception.alert',
      tenantId: companyId,
      actorId: actorId ?? null,
      objectType: 'load',
      objectId: loadId,
      payload: exceptionPayload as unknown as Record<string, unknown>,
    });

    const updatedProps: LoadRecordProps = {
      ...existingProps,
      exception_flag: true,
      exception_reason: dto.description,
      last_location: dto.location || (existingProps.last_location as string | undefined),
      last_status_at: timestamp,
    };

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await recordsRepository.updateRecord(loadId, companyId, { props: updatedProps }, client);
      await insertDurableEvent(client, envelope);
      await client.query('COMMIT');
      return { success: true, eventId: envelope.eventId, exception: exceptionPayload };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // ── Webhook Subscriptions Management ─────────────────────────────────────

  async listWebhookSubscriptions(companyId: string): Promise<WebhookSubscription[]> {
    const { rows } = await db.query<WebhookSubscription>(
      `SELECT * FROM webhook_subscriptions WHERE company_id = $1 ORDER BY created_at DESC`,
      [companyId],
    );
    return rows;
  }

  async createWebhookSubscription(companyId: string, dto: CreateWebhookSubscriptionDto): Promise<WebhookSubscription> {
    const secret = dto.secret || crypto.randomBytes(24).toString('hex');
    const events = Array.isArray(dto.events) && dto.events.length > 0 ? dto.events : ['dispatch.*'];

    const { rows } = await db.query<WebhookSubscription>(
      `INSERT INTO webhook_subscriptions (company_id, name, url, secret, events, enabled)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING *`,
      [companyId, dto.name, dto.url, secret, events],
    );
    return rows[0];
  }

  async updateWebhookSubscription(
    companyId: string,
    id: string,
    dto: UpdateWebhookSubscriptionDto,
  ): Promise<WebhookSubscription> {
    const existing = await db.query<WebhookSubscription>(
      `SELECT * FROM webhook_subscriptions WHERE id = $1 AND company_id = $2`,
      [id, companyId],
    );
    if (!existing.rows[0]) {
      throw new AppError(404, 'Webhook subscription not found');
    }

    const { rows } = await db.query<WebhookSubscription>(
      `UPDATE webhook_subscriptions
       SET name = COALESCE($1, name),
           url = COALESCE($2, url),
           events = COALESCE($3, events),
           enabled = COALESCE($4, enabled),
           secret = COALESCE($5, secret),
           updated_at = NOW()
       WHERE id = $6 AND company_id = $7
       RETURNING *`,
      [
        dto.name ?? null,
        dto.url ?? null,
        dto.events ?? null,
        dto.enabled ?? null,
        dto.secret ?? null,
        id,
        companyId,
      ],
    );
    return rows[0];
  }

  async deleteWebhookSubscription(companyId: string, id: string): Promise<void> {
    const { rowCount } = await db.query(
      `DELETE FROM webhook_subscriptions WHERE id = $1 AND company_id = $2`,
      [id, companyId],
    );
    if (rowCount === 0) {
      throw new AppError(404, 'Webhook subscription not found');
    }
  }

  async listWebhookDeliveryLogs(companyId: string, subscriptionId?: string, limit = 50): Promise<WebhookDeliveryLog[]> {
    if (subscriptionId) {
      const { rows } = await db.query<WebhookDeliveryLog>(
        `SELECT * FROM webhook_delivery_logs
         WHERE company_id = $1 AND subscription_id = $2
         ORDER BY created_at DESC LIMIT $3`,
        [companyId, subscriptionId, limit],
      );
      return rows;
    }

    const { rows } = await db.query<WebhookDeliveryLog>(
      `SELECT * FROM webhook_delivery_logs
       WHERE company_id = $1
       ORDER BY created_at DESC LIMIT $2`,
      [companyId, limit],
    );
    return rows;
  }

  async listOutboxEvents(companyId: string, limit = 50) {
    const { rows } = await db.query(
      `SELECT id, tenant_id, event_id, event_name, status, attempts, created_at, published_at, payload
       FROM event_outbox
       WHERE tenant_id = $1 AND event_name LIKE 'dispatch.%'
       ORDER BY created_at DESC LIMIT $2`,
      [companyId, limit],
    );
    return rows;
  }
}

export const dispatchService = new DispatchService();
