import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import type { Driver } from './fleet.types';
import type {
  DriverTaskEventAction,
  DriverTaskEventRow,
  DriverUserIdentity,
} from './driver-tasks.types';

export interface DriverLoadRow {
  id: string;
  company_id: string;
  collection_id: string;
  props: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface DriverStopRow {
  id: string;
  load_id: string;
  props: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface InsertDriverTaskEventInput {
  companyId: string;
  userId: string;
  driverId: string | null;
  loadId: string;
  stopId: string | null;
  idempotencyKey: string;
  action: DriverTaskEventAction;
  note: string | null;
  failureReason: string | null;
  recipientName: string | null;
  podDocumentId: string | null;
  podUrl: string | null;
  clientRecordedAt: string | null;
}

class DriverTasksRepository {
  async findUserIdentity(userId: string, companyId: string, client?: PoolClient): Promise<DriverUserIdentity | null> {
    const { rows } = await (client ?? db).query<DriverUserIdentity>(
      `SELECT id AS user_id, company_id, email, first_name, last_name, role::text AS role
       FROM users
       WHERE id = $1 AND company_id = $2
       LIMIT 1`,
      [userId, companyId],
    );
    return rows[0] ?? null;
  }

  async findDriverProfile(
    companyId: string,
    userId: string,
    email: string,
    client?: PoolClient,
  ): Promise<Driver | null> {
    const { rows } = await (client ?? db).query<Driver>(
      `SELECT *
       FROM drivers
       WHERE company_id = $1
         AND (user_id = $2 OR lower(coalesce(email, '')) = lower($3))
       ORDER BY (user_id = $2) DESC, created_at ASC
       LIMIT 1`,
      [companyId, userId, email],
    );
    return rows[0] ?? null;
  }

  /**
   * Returns ONLY loads assigned to this authenticated driver within companyId.
   * Matches exclusively by exact driver_user_id, driver_id, or lowercase email —
   * never fuzzy display names — preventing cross-driver or cross-tenant leaks.
   */
  async findAssignedLoads(
    companyId: string,
    identity: { userId: string; driverId: string | null; emails: string[] },
    client?: PoolClient,
  ): Promise<DriverLoadRow[]> {
    const normalizedEmails = Array.from(
      new Set(identity.emails.map((value) => value.trim().toLowerCase()).filter(Boolean)),
    );
    const { rows } = await (client ?? db).query<DriverLoadRow>(
      `SELECT l.id, l.company_id, l.collection_id, l.props, l.created_at, l.updated_at
       FROM data_collections lc
       JOIN collection_records l
         ON l.collection_id = lc.id AND l.company_id = $1
       WHERE lc.company_id = $1
         AND lower(lc.name) = 'loads'
         AND coalesce(l.props->>'status', 'draft') <> 'cancelled'
         AND (
           l.props->>'driver_user_id' = $2
           OR ($3::text IS NOT NULL AND l.props->>'driver_id' = $3)
           OR (array_length($4::text[], 1) IS NOT NULL AND lower(coalesce(l.props->>'driver_email', '')) = ANY($4::text[]))
         )
       ORDER BY
         CASE coalesce(l.props->>'status', 'assigned')
           WHEN 'in_transit' THEN 0
           WHEN 'dispatched' THEN 1
           WHEN 'assigned' THEN 2
           WHEN 'delivered' THEN 3
           WHEN 'completed' THEN 4
           ELSE 5
         END ASC,
         l.created_at DESC`,
      [companyId, identity.userId, identity.driverId, normalizedEmails],
    );
    return rows;
  }

  async findStopsForLoads(
    companyId: string,
    loadIds: string[],
    client?: PoolClient,
  ): Promise<DriverStopRow[]> {
    if (loadIds.length === 0) return [];
    const { rows } = await (client ?? db).query<DriverStopRow>(
      `SELECT s.id,
              s.props->>'load' AS load_id,
              s.props,
              s.created_at,
              s.updated_at
       FROM data_collections sc
       JOIN collection_records s
         ON s.collection_id = sc.id AND s.company_id = $1
       WHERE sc.company_id = $1
         AND lower(sc.name) = 'stops'
         AND s.props->>'load' = ANY($2::text[])
       ORDER BY COALESCE((s.props->>'sequence_index')::int, 9999) ASC, s.created_at ASC`,
      [companyId, loadIds],
    );
    return rows;
  }

  async findClientNames(
    companyId: string,
    clientIds: string[],
    client?: PoolClient,
  ): Promise<Map<string, string>> {
    const valid = Array.from(new Set(clientIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id))));
    if (valid.length === 0) return new Map();
    const { rows } = await (client ?? db).query<{ id: string; name: string }>(
      `SELECT id::text AS id, name FROM clients WHERE company_id = $1 AND id = ANY($2::uuid[])`,
      [companyId, valid],
    );
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  async findEventsForLoads(
    companyId: string,
    loadIds: string[],
    client?: PoolClient,
  ): Promise<DriverTaskEventRow[]> {
    if (loadIds.length === 0) return [];
    const { rows } = await (client ?? db).query<DriverTaskEventRow>(
      `SELECT *
       FROM driver_task_events
       WHERE company_id = $1 AND load_id = ANY($2::uuid[])
       ORDER BY created_at DESC
       LIMIT 200`,
      [companyId, loadIds],
    );
    return rows;
  }

  async findEventByIdempotencyKey(
    companyId: string,
    userId: string,
    idempotencyKey: string,
    client?: PoolClient,
  ): Promise<DriverTaskEventRow | null> {
    const { rows } = await (client ?? db).query<DriverTaskEventRow>(
      `SELECT *
       FROM driver_task_events
       WHERE company_id = $1 AND user_id = $2 AND idempotency_key = $3
       LIMIT 1`,
      [companyId, userId, idempotencyKey],
    );
    return rows[0] ?? null;
  }

  async insertTaskEvent(
    input: InsertDriverTaskEventInput,
    client: PoolClient,
  ): Promise<{ row: DriverTaskEventRow; inserted: boolean }> {
    const { rows } = await client.query<DriverTaskEventRow>(
      `INSERT INTO driver_task_events (
         company_id, user_id, driver_id, load_id, stop_id, idempotency_key,
         action, note, failure_reason, recipient_name, pod_document_id, pod_url, client_recorded_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (company_id, user_id, idempotency_key) DO NOTHING
       RETURNING *`,
      [
        input.companyId,
        input.userId,
        input.driverId,
        input.loadId,
        input.stopId,
        input.idempotencyKey,
        input.action,
        input.note,
        input.failureReason,
        input.recipientName,
        input.podDocumentId,
        input.podUrl,
        input.clientRecordedAt,
      ],
    );
    if (rows[0]) return { row: rows[0], inserted: true };
    const existing = await this.findEventByIdempotencyKey(
      input.companyId,
      input.userId,
      input.idempotencyKey,
      client,
    );
    if (!existing) {
      throw new Error('Failed to load existing idempotent driver task event');
    }
    return { row: existing, inserted: false };
  }

  async insertDeliveryFailureException(
    companyId: string,
    loadId: string,
    stopId: string,
    title: string,
    detail: Record<string, unknown>,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `INSERT INTO fleet_exceptions (company_id, kind, severity, title, detail, status)
       VALUES ($1, 'delivery_failed', 'critical', $2, $3::jsonb, 'active')`,
      [companyId, title, JSON.stringify({ ...detail, load_id: loadId, stop_id: stopId })],
    );
  }

  async findPendingPodRequestForShipments(
    companyId: string,
    shipmentIds: string[],
    client: PoolClient,
  ): Promise<{ id: string; client_id: string | null; label: string; agreed_rate_eur: number | null; shipment_id: string | null } | null> {
    const valid = shipmentIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (valid.length === 0) return null;
    const { rows } = await client.query<{
      id: string;
      client_id: string | null;
      label: string;
      agreed_rate_eur: number | null;
      shipment_id: string | null;
    }>(
      `SELECT id, client_id, label, agreed_rate_eur, shipment_id
       FROM pod_requests
       WHERE company_id = $1
         AND shipment_id = ANY($2::uuid[])
         AND status = 'pending'
         AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [companyId, valid],
    );
    return rows[0] ?? null;
  }
}

export const driverTasksRepository = new DriverTasksRepository();
