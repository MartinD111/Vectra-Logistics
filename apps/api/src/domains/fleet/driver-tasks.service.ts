import type { PoolClient } from 'pg';
import { withTransaction } from '../../core/db/transaction';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordEvent } from '../../core/events/activityLog';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import { recordsRepository } from '../records/records.repository';
import { documentsRepository } from '../documents/documents.repository';
import { podRepository } from '../pod/pod.repository';
import { invoicingService } from '../billing/invoicing.service';
import { dispatchPlanningRepository } from './dispatch-planning.repository';
import { relationIds } from './dispatch-credit.service';
import { driverTasksRepository, type DriverLoadRow, type DriverStopRow } from './driver-tasks.repository';
import {
  DriverPodFieldsSchema,
  DriverStopActionSchema,
  type DriverStopActionDto,
} from './dto/driver-tasks.dto';
import type {
  DriverActionResult,
  DriverFailureReason,
  DriverPodUploadResult,
  DriverProfileView,
  DriverStopAction,
  DriverStopStage,
  DriverStopView,
  DriverTaskEventRow,
  DriverTaskEventView,
  DriverTasksResponse,
  DriverTasksSummary,
  DriverTaskView,
} from './driver-tasks.types';
import type { StopType } from './dispatch.types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}

function normalizeStopType(value: unknown): StopType {
  if (value === 'pickup' || value === 'delivery' || value === 'relay') return value;
  return 'delivery';
}

function deriveStopStage(props: Record<string, unknown>, stopType: StopType): DriverStopStage {
  const driverAction = stringOrNull(props.driver_action);
  if (driverAction === 'failed') return 'failed';
  if (driverAction === 'delivered') return 'delivered';
  if (driverAction === 'picked_up') return 'picked_up';
  if (driverAction === 'arrived') return 'arrived';

  const status = stringOrNull(props.status) ?? 'pending';
  if (status === 'failed') return 'failed';
  if (status === 'completed' || status === 'departed') {
    return stopType === 'pickup' ? 'picked_up' : 'delivered';
  }
  if (status === 'arrived' || status === 'suggested_arrival') return 'arrived';
  return 'pending';
}

function mapStopRow(loadId: string, row: DriverStopRow, fallbackIndex: number): DriverStopView {
  const props = row.props ?? {};
  const stopType = normalizeStopType(props.stop_type);
  const seq = Number(props.sequence_index);
  return {
    id: row.id,
    load_id: loadId,
    sequence_index: Number.isFinite(seq) && seq > 0 ? seq : fallbackIndex,
    stop_type: stopType,
    location_name: stringOrNull(props.location_name) ?? stringOrNull(props.city) ?? `Stop ${fallbackIndex}`,
    address: stringOrNull(props.address),
    eta: isoOrNull(props.eta),
    stage: deriveStopStage(props, stopType),
    raw_status: stringOrNull(props.status) ?? 'pending',
    contact_name: stringOrNull(props.contact_name),
    contact_phone: stringOrNull(props.contact_phone),
    instructions: stringOrNull(props.instructions) ?? stringOrNull(props.notes),
    driver_note: stringOrNull(props.driver_note),
    failure_reason: (stringOrNull(props.failure_reason) as DriverFailureReason | null),
    recipient_name: stringOrNull(props.recipient_name),
    pod_url: stringOrNull(props.pod_url),
    pod_uploaded_at: isoOrNull(props.pod_uploaded_at),
    signature_captured: Boolean(props.signature_captured),
    updated_at: isoOrNull(props.status_updated_at) ?? row.updated_at.toISOString(),
    is_virtual: false,
  };
}

function buildVirtualPrimaryStop(load: DriverLoadRow): DriverStopView {
  const props = load.props ?? {};
  const loadStatus = stringOrNull(props.status) ?? 'assigned';
  const driverAction = stringOrNull(props.driver_action);
  let stage: DriverStopStage = 'pending';
  if (driverAction === 'failed' || props.exception_flag === true) stage = 'failed';
  else if (driverAction === 'delivered' || loadStatus === 'delivered' || loadStatus === 'completed') stage = 'delivered';
  else if (driverAction === 'picked_up') stage = 'picked_up';
  else if (driverAction === 'arrived' || loadStatus === 'in_transit') stage = 'arrived';

  const destination =
    stringOrNull(props.destination) ??
    stringOrNull(props.delivery_address) ??
    stringOrNull(props.route) ??
    stringOrNull(props.load_number) ??
    'Primary delivery';

  return {
    id: 'primary',
    load_id: load.id,
    sequence_index: 1,
    stop_type: 'delivery',
    location_name: destination,
    address: stringOrNull(props.delivery_address) ?? stringOrNull(props.address),
    eta: isoOrNull(props.delivery_eta) ?? isoOrNull(props.eta),
    stage,
    raw_status: loadStatus,
    contact_name: stringOrNull(props.contact_name),
    contact_phone: stringOrNull(props.contact_phone),
    instructions: stringOrNull(props.instructions) ?? stringOrNull(props.notes),
    driver_note: stringOrNull(props.driver_note),
    failure_reason: (stringOrNull(props.failure_reason) as DriverFailureReason | null),
    recipient_name: stringOrNull(props.recipient_name),
    pod_url: stringOrNull(props.pod_url),
    pod_uploaded_at: isoOrNull(props.pod_uploaded_at),
    signature_captured: Boolean(props.signature_captured),
    updated_at: isoOrNull(props.status_updated_at) ?? load.updated_at.toISOString(),
    is_virtual: true,
  };
}

function mapEventRow(row: DriverTaskEventRow): DriverTaskEventView {
  return {
    id: row.id,
    load_id: row.load_id,
    stop_id: row.stop_id,
    idempotency_key: row.idempotency_key,
    action: row.action,
    note: row.note,
    failure_reason: row.failure_reason,
    recipient_name: row.recipient_name,
    pod_url: row.pod_url,
    client_recorded_at: row.client_recorded_at ? row.client_recorded_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
  };
}

function isStageTerminalSuccess(stage: DriverStopStage): boolean {
  return stage === 'picked_up' || stage === 'delivered';
}

function buildSummary(tasks: DriverTaskView[]): DriverTasksSummary {
  let activeLoads = 0;
  let completedLoads = 0;
  let totalStops = 0;
  let completedStops = 0;
  let failedStops = 0;
  let nextLoadId: string | null = null;
  let nextStopId: string | null = null;

  for (const task of tasks) {
    const isCompletedLoad = task.status === 'delivered' || task.status === 'completed';
    if (isCompletedLoad) completedLoads += 1;
    else activeLoads += 1;

    for (const stop of task.stops) {
      totalStops += 1;
      if (isStageTerminalSuccess(stop.stage)) completedStops += 1;
      else if (stop.stage === 'failed') failedStops += 1;

      if (!nextStopId && !isStageTerminalSuccess(stop.stage) && stop.stage !== 'failed') {
        nextLoadId = task.load_id;
        nextStopId = stop.id;
      }
    }
  }

  return {
    total_loads: tasks.length,
    active_loads: activeLoads,
    completed_loads: completedLoads,
    total_stops: totalStops,
    completed_stops: completedStops,
    failed_stops: failedStops,
    next_load_id: nextLoadId,
    next_stop_id: nextStopId,
  };
}

function stopStatusForDriverAction(action: DriverStopAction): string {
  switch (action) {
    case 'arrived':
      return 'arrived';
    case 'picked_up':
    case 'delivered':
      return 'completed';
    case 'failed':
      return 'pending';
  }
}

function isLoadOwnedByDriver(
  props: Record<string, unknown>,
  identity: { userId: string; driverId: string | null; emails: string[] },
): boolean {
  if (stringOrNull(props.driver_user_id) === identity.userId) return true;
  if (identity.driverId && stringOrNull(props.driver_id) === identity.driverId) return true;
  const loadEmail = stringOrNull(props.driver_email)?.toLowerCase();
  if (loadEmail && identity.emails.includes(loadEmail)) return true;
  return false;
}

class DriverTasksService {
  private async resolveIdentity(companyId: string, userId: string, client?: PoolClient): Promise<{
    profile: DriverProfileView;
    match: { userId: string; driverId: string | null; emails: string[] };
  }> {
    const user = await driverTasksRepository.findUserIdentity(userId, companyId, client);
    if (!user) throw new AppError(401, 'Authenticated user not found in company');

    const driver = await driverTasksRepository.findDriverProfile(companyId, user.user_id, user.email, client);
    const fullName =
      (driver ? [driver.first_name, driver.last_name].filter(Boolean).join(' ') : '') ||
      [user.first_name, user.last_name].filter(Boolean).join(' ') ||
      user.email;

    const emails = Array.from(
      new Set([user.email, driver?.email ?? ''].map((value) => value.trim().toLowerCase()).filter(Boolean)),
    );

    return {
      profile: {
        driver_id: driver?.id ?? null,
        user_id: user.user_id,
        name: fullName,
        email: user.email,
        phone: driver?.phone ?? null,
        license_number: driver?.license_number ?? null,
        role: user.role,
      },
      match: {
        userId: user.user_id,
        driverId: driver?.id ?? null,
        emails,
      },
    };
  }

  private async assembleTasks(
    companyId: string,
    loads: DriverLoadRow[],
    client?: PoolClient,
  ): Promise<DriverTaskView[]> {
    const loadIds = loads.map((row) => row.id);
    const clientIds = loads.flatMap((row) => relationIds(row.props?.client));

    const [stops, events, clientNames] = await Promise.all([
      driverTasksRepository.findStopsForLoads(companyId, loadIds, client),
      driverTasksRepository.findEventsForLoads(companyId, loadIds, client),
      driverTasksRepository.findClientNames(companyId, clientIds, client),
    ]);

    const stopsByLoad = new Map<string, DriverStopRow[]>();
    for (const stop of stops) {
      const bucket = stopsByLoad.get(stop.load_id) ?? [];
      bucket.push(stop);
      stopsByLoad.set(stop.load_id, bucket);
    }

    const eventsByLoad = new Map<string, DriverTaskEventView[]>();
    for (const ev of events) {
      const bucket = eventsByLoad.get(ev.load_id) ?? [];
      bucket.push(mapEventRow(ev));
      eventsByLoad.set(ev.load_id, bucket);
    }

    // Security invariant: never return agreed_rate, client credit limits, or financial margins.
    return loads.map((load) => {
      const props = load.props ?? {};
      const linkedClientId = relationIds(props.client)[0];
      const clientName =
        (linkedClientId ? clientNames.get(linkedClientId) : null) ??
        (typeof props.client_name === 'string' && props.client_name.trim() ? props.client_name.trim() : null);

      const loadStops = stopsByLoad.get(load.id) ?? [];
      const mappedStops =
        loadStops.length > 0
          ? loadStops.map((row, idx) => mapStopRow(load.id, row, idx + 1))
          : [buildVirtualPrimaryStop(load)];

      return {
        load_id: load.id,
        load_number: stringOrNull(props.load_number) ?? load.id.slice(0, 8).toUpperCase(),
        status: stringOrNull(props.status) ?? 'assigned',
        client_name: clientName,
        tractor_plate: stringOrNull(props.tractor_plate) ?? stringOrNull(props.vehicle_plate),
        trailer_plate: stringOrNull(props.trailer_plate),
        carrier_name: stringOrNull(props.carrier),
        assigned_at: isoOrNull(props.assigned_at),
        dispatched_at: isoOrNull(props.dispatched_at),
        completed_at: isoOrNull(props.completed_at),
        pod_url: stringOrNull(props.pod_url),
        stops: mappedStops,
        recent_events: (eventsByLoad.get(load.id) ?? []).slice(0, 12),
      };
    });
  }

  async listTasks(companyId: string, userId: string): Promise<DriverTasksResponse> {
    const { profile, match } = await this.resolveIdentity(companyId, userId);
    const loads = await driverTasksRepository.findAssignedLoads(companyId, match);
    const tasks = await this.assembleTasks(companyId, loads);
    return {
      driver: profile,
      summary: buildSummary(tasks),
      tasks,
      generated_at: new Date().toISOString(),
    };
  }

  private async loadSingleTaskView(
    companyId: string,
    loadId: string,
    client?: PoolClient,
  ): Promise<DriverTaskView> {
    const record = await recordsRepository.findRecord(loadId, companyId);
    if (!record) throw new AppError(404, 'Assigned load not found');
    const tasks = await this.assembleTasks(
      companyId,
      [{
        id: record.id,
        company_id: record.company_id,
        collection_id: record.collection_id,
        props: record.props,
        created_at: record.created_at,
        updated_at: record.updated_at,
      }],
      client,
    );
    return tasks[0];
  }

  async recordStopAction(
    companyId: string,
    userId: string,
    loadId: string,
    stopId: string,
    body: unknown,
  ): Promise<DriverActionResult> {
    if (!UUID_RE.test(loadId)) throw new AppError(400, 'Invalid load ID');
    const parsed = DriverStopActionSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const dto: DriverStopActionDto = parsed.data;

    const txResult = await withTransaction(async (client) => {
      const { profile, match } = await this.resolveIdentity(companyId, userId, client);

      const lockedLoad = await dispatchPlanningRepository.lockRecord(client, companyId, loadId, 'loads');
      if (!lockedLoad || !isLoadOwnedByDriver(lockedLoad.props, match)) {
        throw new AppError(404, 'Assigned load not found');
      }

      const existingEvent = await driverTasksRepository.findEventByIdempotencyKey(
        companyId,
        userId,
        dto.idempotency_key,
        client,
      );
      if (existingEvent) {
        if (existingEvent.load_id !== loadId) {
          throw new AppError(409, 'Idempotency key already used for a different load');
        }
        return { replay: true, event: existingEvent, loadNumber: stringOrNull(lockedLoad.props.load_number) ?? loadId };
      }

      const nowIso = new Date().toISOString();
      const loadStops = await driverTasksRepository.findStopsForLoads(companyId, [loadId], client);
      let targetStop: DriverStopRow | null = null;
      if (stopId !== 'primary') {
        targetStop = loadStops.find((row) => row.id === stopId) ?? null;
        if (!targetStop) throw new AppError(404, 'Stop not found on assigned load');
      } else if (loadStops.length > 0) {
        targetStop = loadStops[0];
      }

      const nextStopStatus = stopStatusForDriverAction(dto.action);
      if (targetStop) {
        const nextStopProps: Record<string, unknown> = {
          ...targetStop.props,
          status: nextStopStatus,
          driver_action: dto.action,
          manual_override: true,
          status_updated_at: nowIso,
          driver_note: dto.note ?? targetStop.props.driver_note ?? null,
          failure_reason: dto.action === 'failed' ? (dto.failure_reason ?? 'other') : null,
        };
        await recordsRepository.updateRecord(targetStop.id, companyId, { props: nextStopProps }, client);
        targetStop.props = nextStopProps;
      }

      // Synchronize parent load lifecycle status cleanly without overwriting terminal completed loads.
      const existingLoadProps = lockedLoad.props ?? {};
      const currentLoadStatus = stringOrNull(existingLoadProps.status) ?? 'assigned';
      let nextLoadStatus = currentLoadStatus;
      if (dto.action === 'arrived' || dto.action === 'picked_up') {
        if (currentLoadStatus === 'draft' || currentLoadStatus === 'assigned' || currentLoadStatus === 'dispatched') {
          nextLoadStatus = 'in_transit';
        }
      } else if (dto.action === 'delivered') {
        const allStopsCompleted =
          loadStops.length === 0 ||
          loadStops.every((row) => {
            const st = normalizeStopType(row.props.stop_type);
            const stage = deriveStopStage(row.props, st);
            return stage === 'delivered' || stage === 'picked_up';
          });
        if (allStopsCompleted && currentLoadStatus !== 'completed') {
          nextLoadStatus = 'delivered';
        } else if (currentLoadStatus === 'assigned' || currentLoadStatus === 'dispatched') {
          nextLoadStatus = 'in_transit';
        }
      }

      const nextLoadProps: Record<string, unknown> = {
        ...existingLoadProps,
        status: nextLoadStatus,
        status_updated_at: nowIso,
        ...(targetStop ? {} : {
          driver_action: dto.action,
          driver_note: dto.note ?? existingLoadProps.driver_note ?? null,
          failure_reason: dto.action === 'failed' ? (dto.failure_reason ?? 'other') : null,
        }),
        ...(nextLoadStatus === 'delivered' ? { completed_at: nowIso } : {}),
        ...(dto.action === 'failed' ? {
          exception_flag: true,
          exception_reason: dto.note ?? dto.failure_reason ?? 'Delivery failed',
        } : {}),
      };
      await recordsRepository.updateRecord(loadId, companyId, { props: nextLoadProps }, client);

      const loadNumber = stringOrNull(existingLoadProps.load_number) ?? loadId.slice(0, 8).toUpperCase();
      if (dto.action === 'failed') {
        const locationLabel = targetStop ? stringOrNull(targetStop.props.location_name) : null;
        await driverTasksRepository.insertDeliveryFailureException(
          companyId,
          loadId,
          targetStop?.id ?? 'primary',
          `Delivery issue on ${loadNumber}${locationLabel ? ` (${locationLabel})` : ''}`,
          {
            failure_reason: dto.failure_reason ?? 'other',
            note: dto.note ?? null,
            driver_name: profile.name,
            reported_by: userId,
          },
          client,
        );
      }

      const { row: eventRow, inserted } = await driverTasksRepository.insertTaskEvent(
        {
          companyId,
          userId,
          driverId: profile.driver_id,
          loadId,
          stopId: targetStop?.id ?? 'primary',
          idempotencyKey: dto.idempotency_key,
          action: dto.action,
          note: dto.note ?? null,
          failureReason: dto.action === 'failed' ? (dto.failure_reason ?? 'other') : null,
          recipientName: null,
          podDocumentId: null,
          podUrl: null,
          clientRecordedAt: dto.client_recorded_at ?? null,
        },
        client,
      );

      if (inserted) {
        await insertDurableEvent(
          client,
          createDurableEventEnvelope({
            tenantId: companyId,
            actorId: userId,
            eventName: dto.action === 'failed' ? 'dispatch.exception.alert' : 'driver.stop.updated',
            objectType: 'load',
            objectId: loadId,
            payload: {
              load_id: loadId,
              load_number: loadNumber,
              stop_id: targetStop?.id ?? 'primary',
              action: dto.action,
              failure_reason: dto.failure_reason ?? null,
              note: dto.note ?? null,
              driver_name: profile.name,
              client_recorded_at: dto.client_recorded_at ?? null,
            },
          }),
        );
      }

      return { replay: !inserted, event: eventRow, loadNumber };
    });

    if (!txResult.replay) {
      emitToRoom(`company:${companyId}`, 'driver:task_updated', {
        load_id: loadId,
        stop_id: txResult.event.stop_id,
        action: txResult.event.action,
        at: txResult.event.created_at.toISOString(),
      });
      await recordEvent({
        tenantId: companyId,
        actorId: userId,
        verb: `driver.stop.${txResult.event.action}`,
        objectType: 'load',
        objectId: loadId,
        payload: {
          load_number: txResult.loadNumber,
          stop_id: txResult.event.stop_id,
          failure_reason: txResult.event.failure_reason,
        },
      });
    }

    const task = await this.loadSingleTaskView(companyId, loadId);
    return {
      ok: true,
      idempotent_replay: txResult.replay,
      event: mapEventRow(txResult.event),
      task,
    };
  }

  async uploadDriverPod(
    companyId: string,
    userId: string,
    loadId: string,
    rawFields: unknown,
    file: { filename: string; originalname: string; mimetype: string; size: number },
  ): Promise<DriverPodUploadResult> {
    if (!UUID_RE.test(loadId)) throw new AppError(400, 'Invalid load ID');
    const parsed = DriverPodFieldsSchema.safeParse(rawFields);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const dto = parsed.data;
    const fileUrl = `/uploads/${file.filename}`;

    const txResult = await withTransaction(async (client) => {
      const { profile, match } = await this.resolveIdentity(companyId, userId, client);

      const lockedLoad = await dispatchPlanningRepository.lockRecord(client, companyId, loadId, 'loads');
      if (!lockedLoad || !isLoadOwnedByDriver(lockedLoad.props, match)) {
        throw new AppError(404, 'Assigned load not found');
      }

      const existingEvent = await driverTasksRepository.findEventByIdempotencyKey(
        companyId,
        userId,
        dto.idempotency_key,
        client,
      );
      if (existingEvent) {
        if (existingEvent.load_id !== loadId) {
          throw new AppError(409, 'Idempotency key already used for a different load');
        }
        return {
          replay: true,
          event: existingEvent,
          podUrl: existingEvent.pod_url ?? fileUrl,
          documentId: existingEvent.pod_document_id,
          loadNumber: stringOrNull(lockedLoad.props.load_number) ?? loadId,
          matchedPodRequest: null,
        };
      }

      const loadStops = await driverTasksRepository.findStopsForLoads(companyId, [loadId], client);
      let targetStop: DriverStopRow | null = null;
      if (dto.stop_id && dto.stop_id !== 'primary') {
        targetStop = loadStops.find((row) => row.id === dto.stop_id) ?? null;
        if (!targetStop) throw new AppError(404, 'Stop not found on assigned load');
      } else if (loadStops.length > 0) {
        targetStop =
          loadStops.find((row) => normalizeStopType(row.props.stop_type) === 'delivery' && !isStageTerminalSuccess(deriveStopStage(row.props, 'delivery'))) ??
          loadStops[loadStops.length - 1];
      }

      const shipmentIds = relationIds(lockedLoad.props?.shipments);
      const primaryShipmentId = shipmentIds.find((id) => UUID_RE.test(id)) ?? null;
      const nowIso = new Date().toISOString();

      const doc = await documentsRepository.insert(
        {
          subject: 'shipment',
          subjectId: primaryShipmentId,
          documentType: 'pod',
          fileUrl,
          fileName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          issuedAt: nowIso.slice(0, 10),
          expiresAt: null,
          uploadedBy: userId,
          companyId,
        },
        client,
      );

      if (targetStop) {
        const nextStopProps: Record<string, unknown> = {
          ...targetStop.props,
          status: 'completed',
          driver_action: 'delivered',
          manual_override: true,
          status_updated_at: nowIso,
          pod_url: fileUrl,
          pod_document_id: doc.id,
          pod_uploaded_at: nowIso,
          recipient_name: dto.recipient_name ?? targetStop.props.recipient_name ?? null,
          driver_note: dto.note ?? targetStop.props.driver_note ?? null,
          signature_captured: Boolean(dto.signature_data_url) || Boolean(targetStop.props.signature_captured),
          failure_reason: null,
        };
        await recordsRepository.updateRecord(targetStop.id, companyId, { props: nextStopProps }, client);
        targetStop.props = nextStopProps;
      }

      const allStopsCompleted =
        loadStops.length === 0 ||
        loadStops.every((row) => {
          const st = normalizeStopType(row.props.stop_type);
          const stage = deriveStopStage(row.props, st);
          return stage === 'delivered' || stage === 'picked_up';
        });

      const existingLoadProps = lockedLoad.props ?? {};
      const currentLoadStatus = stringOrNull(existingLoadProps.status) ?? 'assigned';
      const nextLoadStatus =
        allStopsCompleted && currentLoadStatus !== 'completed'
          ? 'delivered'
          : currentLoadStatus === 'assigned' || currentLoadStatus === 'dispatched'
            ? 'in_transit'
            : currentLoadStatus;

      await recordsRepository.updateRecord(
        loadId,
        companyId,
        {
          props: {
            ...existingLoadProps,
            status: nextLoadStatus,
            status_updated_at: nowIso,
            pod_url: fileUrl,
            pod_document_id: doc.id,
            pod_uploaded_at: nowIso,
            recipient_name: dto.recipient_name ?? existingLoadProps.recipient_name ?? null,
            signature_captured: Boolean(dto.signature_data_url) || Boolean(existingLoadProps.signature_captured),
            ...(targetStop ? {} : { driver_action: 'delivered', driver_note: dto.note ?? existingLoadProps.driver_note ?? null }),
            ...(nextLoadStatus === 'delivered' ? { completed_at: nowIso } : {}),
          },
        },
        client,
      );

      // If a pending pod_request exists for a linked shipment, consume it atomically.
      const pendingPodReq = await driverTasksRepository.findPendingPodRequestForShipments(
        companyId,
        shipmentIds,
        client,
      );
      if (pendingPodReq) {
        await podRepository.markDelivered(pendingPodReq.id, doc.id, fileUrl, client);
        if (pendingPodReq.shipment_id) {
          await podRepository.deliverShipment(client, pendingPodReq.shipment_id, companyId);
        }
      }

      const { row: eventRow, inserted } = await driverTasksRepository.insertTaskEvent(
        {
          companyId,
          userId,
          driverId: profile.driver_id,
          loadId,
          stopId: targetStop?.id ?? 'primary',
          idempotencyKey: dto.idempotency_key,
          action: 'pod_uploaded',
          note: dto.note ?? null,
          failureReason: null,
          recipientName: dto.recipient_name ?? null,
          podDocumentId: doc.id,
          podUrl: fileUrl,
          clientRecordedAt: dto.client_recorded_at ?? null,
        },
        client,
      );

      const loadNumber = stringOrNull(existingLoadProps.load_number) ?? loadId.slice(0, 8).toUpperCase();
      if (inserted) {
        await insertDurableEvent(
          client,
          createDurableEventEnvelope({
            tenantId: companyId,
            actorId: userId,
            eventName: 'pod.delivered',
            objectType: 'load',
            objectId: loadId,
            payload: {
              load_id: loadId,
              load_number: loadNumber,
              stop_id: targetStop?.id ?? 'primary',
              pod_url: fileUrl,
              document_id: doc.id,
              recipient_name: dto.recipient_name ?? null,
              driver_name: profile.name,
            },
          }),
        );
      }

      return {
        replay: !inserted,
        event: eventRow,
        podUrl: eventRow.pod_url ?? fileUrl,
        documentId: eventRow.pod_document_id ?? doc.id,
        loadNumber,
        matchedPodRequest: pendingPodReq,
      };
    });

    if (!txResult.replay) {
      emitToRoom(`company:${companyId}`, 'pod:delivered', {
        load_id: loadId,
        stop_id: txResult.event.stop_id,
        pod_url: txResult.podUrl,
        delivered_at: txResult.event.created_at.toISOString(),
      });
      emitToRoom(`company:${companyId}`, 'driver:task_updated', {
        load_id: loadId,
        stop_id: txResult.event.stop_id,
        action: 'pod_uploaded',
        at: txResult.event.created_at.toISOString(),
      });
      await recordEvent({
        tenantId: companyId,
        actorId: userId,
        verb: 'driver.pod.uploaded',
        objectType: 'load',
        objectId: loadId,
        payload: {
          load_number: txResult.loadNumber,
          stop_id: txResult.event.stop_id,
          pod_url: txResult.podUrl,
        },
      });
      if (txResult.matchedPodRequest?.client_id) {
        await invoicingService
          .autoDraftInvoice({
            companyId,
            clientId: txResult.matchedPodRequest.client_id,
            podRequestId: txResult.matchedPodRequest.id,
            label: txResult.matchedPodRequest.label,
            agreedRateEur:
              txResult.matchedPodRequest.agreed_rate_eur == null
                ? null
                : Number(txResult.matchedPodRequest.agreed_rate_eur),
            podUrl: txResult.podUrl,
          })
          .catch(() => {
            console.error('[DriverPOD] Invoice draft could not be created for confirmed delivery', loadId);
          });
      }
    }

    const task = await this.loadSingleTaskView(companyId, loadId);
    return {
      ok: true,
      idempotent_replay: txResult.replay,
      pod_url: txResult.podUrl,
      document_id: txResult.documentId,
      event: mapEventRow(txResult.event),
      task,
    };
  }
}

export const driverTasksService = new DriverTasksService();
