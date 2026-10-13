import { db } from '../../core/db';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../core/db/transaction';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import { Shipment, Capacity } from './marketplace.types';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { CreateCapacityDto } from './dto/create-capacity.dto';
import { AssignShipmentDto } from './dto/assign-shipment.dto';

class MarketplaceRepository {
  // ── Shipments ─────────────────────────────────────────────────────────────

  async findActiveShipments(): Promise<Shipment[]> {
    const { rows } = await db.query<Shipment>(
      `SELECT * FROM shipments WHERE status IN ('pending', 'matched', 'booked', 'in_transit')
       ORDER BY created_at DESC`,
    );
    return rows;
  }

  async findCapacityById(capacityId: string): Promise<Capacity | null> {
    const { rows } = await db.query<Capacity>(
      `SELECT * FROM capacity_listings WHERE id = $1 LIMIT 1`,
      [capacityId],
    );
    return rows[0] ?? null;
  }

  async cancelShipment(shipmentId: string, userId: string): Promise<Shipment | null> {
    // Only the owner (creator) of the shipment can cancel it, and only when
    // not yet completed/delivered.
    const { rows } = await db.query<Shipment>(
      `UPDATE shipments
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND user_id = $2
         AND status NOT IN ('completed', 'delivered', 'cancelled')
       RETURNING *`,
      [shipmentId, userId],
    );
    return rows[0] ?? null;
  }

  async cancelCapacity(capacityId: string, userId: string): Promise<Capacity | null> {
    const { rows } = await db.query<Capacity>(
      `UPDATE capacity_listings
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND user_id = $2
         AND status NOT IN ('completed', 'cancelled')
       RETURNING *`,
      [capacityId, userId],
    );
    return rows[0] ?? null;
  }

  async createShipment(userId: string, dto: CreateShipmentDto): Promise<Shipment> {
    const { rows } = await db.query<Shipment>(
      `INSERT INTO shipments (
        user_id, pickup_address, pickup_lat, pickup_lng,
        delivery_address, delivery_lat, delivery_lng,
        cargo_weight_kg, cargo_volume_m3, pallet_count, cargo_type,
        pickup_window_start, pickup_window_end, delivery_deadline
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        userId,
        dto.pickup_address, dto.pickup_lat, dto.pickup_lng,
        dto.delivery_address, dto.delivery_lat, dto.delivery_lng,
        dto.cargo_weight_kg, dto.cargo_volume_m3, dto.pallet_count, dto.cargo_type,
        dto.pickup_window_start, dto.pickup_window_end, dto.delivery_deadline,
      ],
    );
    return rows[0];
  }

  // ── Capacities ────────────────────────────────────────────────────────────

  async findActiveCapacities(): Promise<Capacity[]> {
    const { rows } = await db.query<Capacity>(
      `SELECT * FROM capacity_listings WHERE status = $1 ORDER BY created_at DESC`,
      ['available'],
    );
    return rows;
  }

  async createCapacity(userId: string, dto: CreateCapacityDto): Promise<Capacity> {
    const { rows } = await db.query<Capacity>(
      `INSERT INTO capacity_listings (
        user_id, vehicle_id, origin_address, origin_lat, origin_lng,
        destination_address, destination_lat, destination_lng,
        departure_time, delivery_deadline, available_weight_kg,
        available_volume_m3, available_pallets, route_polyline
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        userId,
        dto.vehicle_id,
        dto.origin_address, dto.origin_lat, dto.origin_lng,
        dto.destination_address, dto.destination_lat, dto.destination_lng,
        dto.departure_time, dto.delivery_deadline,
        dto.available_weight_kg, dto.available_volume_m3, dto.available_pallets,
        dto.route_polyline ?? null,
      ],
    );
    return rows[0];
  }

  // ── Assignment ────────────────────────────────────────────────────────────

  async assignShipmentToVehicle(
    shipmentId: string,
    dto: AssignShipmentDto,
    companyId: string,
    actorId: string,
  ): Promise<Shipment | null> {
    return withTransaction((client) => this.assignShipmentToVehicleWithClient(
      client,
      shipmentId,
      dto,
      companyId,
      actorId,
    ));
  }

  /** Must be called inside a transaction; exposed so concurrency tests use the same locked path. */
  async assignShipmentToVehicleWithClient(
    client: PoolClient,
    shipmentId: string,
    dto: AssignShipmentDto,
    companyId: string,
    actorId: string,
  ): Promise<Shipment | null> {
    const { rows: ownerRows } = await client.query<{ user_id: string }>(
      'SELECT user_id FROM shipments WHERE id = $1',
      [shipmentId],
    );
    const ownerUserId = ownerRows[0]?.user_id;
    if (!ownerUserId) return null;

    // Lock actor and shipment owner user rows in UUID order. This avoids upgrading
    // an actor share lock when the actor owns the shipment and keeps cross-actor
    // transactions from acquiring those user locks in opposite order.
    const lockedUsers = new Map<string, string | null>();
    for (const userId of [...new Set([actorId, ownerUserId])].sort()) {
      const { rows } = await client.query<{ company_id: string | null }>(
        'SELECT company_id FROM users WHERE id = $1 FOR UPDATE',
        [userId],
      );
      lockedUsers.set(userId, rows[0]?.company_id ?? null);
    }
    if (lockedUsers.get(actorId) !== companyId) return null;
    const shipperCompanyId = lockedUsers.get(ownerUserId);
    if (!shipperCompanyId) return null;

    // Recheck the owner link after taking its row lock, then lock shipment state.
    const { rows: shipmentRows } = await client.query<{
      id: string;
      user_id: string;
      status: string;
      carrier_company_id: string | null;
      shipper_company_id: string;
    }>(
      `SELECT s.id, s.user_id, s.status, s.carrier_company_id,
              $3::uuid AS shipper_company_id
       FROM shipments s
       WHERE s.id = $1 AND s.user_id = $2
       FOR UPDATE OF s`,
      [shipmentId, ownerUserId, shipperCompanyId],
    );
    const shipment = shipmentRows[0];
    if (!shipment) return null;

    const sameCompany = shipment.shipper_company_id === companyId;
    let acceptedBookingId: string | null = null;
    if (sameCompany) {
      if (shipment.status !== 'pending' || dto.booking_id) return null;
    } else {
      if (shipment.status !== 'booked' || shipment.carrier_company_id !== companyId) return null;
      const { rows: bookingRows } = await client.query<{ id: string }>(
        `SELECT b.id
         FROM bookings b
         WHERE b.shipment_id = $1
           AND b.shipper_company_id = $2
           AND b.carrier_company_id = $3
           AND b.status = 'confirmed'
           AND ($4::uuid IS NULL OR b.id = $4)
         ORDER BY b.created_at, b.id
         FOR UPDATE`,
        [shipmentId, shipment.shipper_company_id, companyId, dto.booking_id ?? null],
      );
      // Without an explicit id, more than one matching accepted booking is ambiguous.
      if (bookingRows.length !== 1) return null;
      acceptedBookingId = bookingRows[0].id;
    }

    const { rows: vehicleRows } = await client.query<{ company_id: string }>(
      'SELECT company_id FROM vehicles WHERE id = $1 FOR UPDATE',
      [dto.vehicle_id],
    );
    const expectedCarrierId = sameCompany ? companyId : shipment.carrier_company_id;
    if (!expectedCarrierId || vehicleRows[0]?.company_id !== expectedCarrierId) return null;

    if (dto.driver_id) {
      const { rows: driverRows } = await client.query<{ company_id: string }>(
        'SELECT company_id FROM drivers WHERE id = $1 FOR UPDATE',
        [dto.driver_id],
      );
      if (driverRows[0]?.company_id !== expectedCarrierId) return null;
    }

    // An old row with missing/unverifiable resource IDs stays historical. Never
    // overwrite it or infer a resource by plate/name during a new assignment.
    const { rows: existingRows } = await client.query<{ shipment_id: string }>(
      'SELECT shipment_id FROM shipment_assignments WHERE shipment_id = $1 FOR UPDATE',
      [shipmentId],
    );
    if (existingRows.length > 0) return null;

    const { rows: updatedRows } = await client.query<Shipment>(
      `UPDATE shipments
       SET status = 'assigned', carrier_company_id = $2, updated_at = NOW()
       WHERE id = $1 AND status = $3
       RETURNING *`,
      [shipmentId, expectedCarrierId, sameCompany ? 'pending' : 'booked'],
    );
    if (updatedRows.length !== 1) return null;

    await client.query(
      `INSERT INTO shipment_assignments
         (shipment_id, vehicle_id, driver_id, carrier_company_id, booking_id, assigned_by, assigned_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
      [shipmentId, dto.vehicle_id, dto.driver_id ?? null, expectedCarrierId, acceptedBookingId, actorId],
    );

    await insertDurableEvent(client, createDurableEventEnvelope({
      eventName: 'marketplace.shipment.assigned',
      tenantId: shipment.shipper_company_id,
      actorId,
      objectType: 'shipment',
      objectId: shipmentId,
      payload: {
        shipment_id: shipmentId,
        vehicle_id: dto.vehicle_id,
        driver_id: dto.driver_id ?? null,
        carrier_company_id: expectedCarrierId,
        booking_id: acceptedBookingId,
      },
    }));

    return updatedRows[0];
  }

  // ── Booking ───────────────────────────────────────────────────────────────

  async bookShipment(shipmentId: string, carrierCompanyId: string): Promise<Shipment | null> {
    return withTransaction(async (client) => {
      // Booking creation belongs to the Phase 100 quote flow. Until then, this
      // legacy transition may only consume one already-accepted booking; a
      // carrier ID supplied by the caller is never booking evidence.
      const { rows: bookings } = await client.query<{
        booking_id: string;
        carrier_company_id: string;
      }>(
        `SELECT b.id AS booking_id, b.carrier_company_id
         FROM shipments s
         JOIN users shipper ON shipper.id = s.user_id
         JOIN bookings b ON b.shipment_id = s.id
           AND b.shipper_company_id = shipper.company_id
           AND b.status = 'confirmed'
         JOIN capacity_listings capacity ON capacity.id = b.capacity_listing_id
         JOIN users carrier ON carrier.id = capacity.user_id
           AND carrier.company_id = b.carrier_company_id
         WHERE s.id = $1 AND s.status = 'pending'
         ORDER BY b.id
         FOR UPDATE OF s, b`,
        [shipmentId],
      );

      // Multiple accepted bookings are ambiguous and must be resolved by the
      // offer workflow before the shipment can move to booked.
      if (bookings.length !== 1 || bookings[0].carrier_company_id !== carrierCompanyId) {
        return null;
      }

      const { rows } = await client.query<Shipment>(
        `UPDATE shipments
         SET status = 'booked', carrier_company_id = $2, updated_at = NOW()
         WHERE id = $1 AND status = 'pending'
         RETURNING *`,
        [shipmentId, carrierCompanyId],
      );
      return rows[0] ?? null;
    });
  }

  // ── Archive ───────────────────────────────────────────────────────────────
  //
  // archive_logs schema (run once in a migration):
  //
  //   CREATE TABLE IF NOT EXISTS archive_logs (
  //     id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  //     shipment_id     UUID NOT NULL REFERENCES shipments(id),
  //     company_id      UUID NOT NULL,
  //     carrier_company_id UUID,
  //     pickup_address  TEXT NOT NULL,
  //     delivery_address TEXT NOT NULL,
  //     cargo_type      TEXT,
  //     cargo_weight_kg NUMERIC,
  //     final_status    TEXT NOT NULL,
  //     driver_id       UUID REFERENCES drivers(id),
  //     vehicle_id      UUID REFERENCES vehicles(id),
  //     cmr_document_url TEXT,
  //     final_rate_eur  NUMERIC,
  //     archived_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  //   );
  //
  //   CREATE UNIQUE INDEX IF NOT EXISTS archive_logs_shipment_id_idx
  //     ON archive_logs (shipment_id);

  async archiveShipment(
    shipmentId: string,
    companyId: string,
    opts: {
      carrierCompanyId?: string;
      driverId?: string;
      vehicleId?: string;
      cmrDocumentUrl?: string;
      finalRateEur?: number;
      finalStatus: string;
    },
  ): Promise<void> {
    const shipment = await this.findShipmentById(shipmentId);
    if (!shipment) return;

    await db.query(
      `INSERT INTO archive_logs (
         shipment_id, company_id, carrier_company_id,
         pickup_address, delivery_address,
         cargo_type, cargo_weight_kg,
         final_status, driver_id, vehicle_id,
         cmr_document_url, final_rate_eur
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (shipment_id) DO UPDATE
         SET final_status     = EXCLUDED.final_status,
             driver_id        = COALESCE(EXCLUDED.driver_id,        archive_logs.driver_id),
             vehicle_id       = COALESCE(EXCLUDED.vehicle_id,       archive_logs.vehicle_id),
             cmr_document_url = COALESCE(EXCLUDED.cmr_document_url, archive_logs.cmr_document_url),
             final_rate_eur   = COALESCE(EXCLUDED.final_rate_eur,   archive_logs.final_rate_eur),
             archived_at      = NOW()`,
      [
        shipmentId,
        companyId,
        opts.carrierCompanyId ?? null,
        shipment.pickup_address,
        shipment.delivery_address,
        shipment.cargo_type ?? null,
        shipment.cargo_weight_kg ?? null,
        opts.finalStatus,
        opts.driverId ?? null,
        opts.vehicleId ?? null,
        opts.cmrDocumentUrl ?? null,
        opts.finalRateEur ?? null,
      ],
    );
  }

  async findShipmentById(shipmentId: string): Promise<Shipment | null> {
    const { rows } = await db.query<Shipment>(
      `SELECT * FROM shipments WHERE id = $1 LIMIT 1`,
      [shipmentId],
    );
    return rows[0] ?? null;
  }

  async getShipmentHistory(companyId: string): Promise<ArchiveLog[]> {
    const { rows } = await db.query<ArchiveLog>(
      `SELECT * FROM (
         SELECT
           a.id, a.shipment_id, a.company_id, a.carrier_company_id,
           a.pickup_address, a.delivery_address,
           a.cargo_type, a.cargo_weight_kg,
           a.final_status, a.cmr_document_url, a.final_rate_eur,
           a.archived_at,
           d.first_name AS driver_first_name,
           d.last_name AS driver_last_name,
           NULL::text AS driver_name,
           NULL::text AS load_number,
           v.license_plate AS vehicle_license_plate,
           s.settlement_amount, s.settlement_status
         FROM archive_logs a
         LEFT JOIN drivers d ON d.id = a.driver_id
         LEFT JOIN vehicles v ON v.id = a.vehicle_id
         LEFT JOIN settlements s ON s.shipment_id = a.shipment_id
         WHERE a.company_id = $1
            OR a.carrier_company_id = $1

         UNION ALL

         SELECT
           r.id, r.id AS shipment_id, r.company_id, NULL::uuid AS carrier_company_id,
           COALESCE(pickup.address, '—') AS pickup_address,
           COALESCE(delivery.address, '—') AS delivery_address,
           NULL::text AS cargo_type,
           NULL::numeric AS cargo_weight_kg,
           r.props->>'status' AS final_status,
           NULL::text AS cmr_document_url,
           NULLIF(r.props->>'agreed_rate', '')::numeric AS final_rate_eur,
           COALESCE(NULLIF(r.props->>'completed_at', '')::timestamptz, r.updated_at) AS archived_at,
           NULL::text AS driver_first_name,
           NULL::text AS driver_last_name,
           NULLIF(r.props->>'driver', '') AS driver_name,
           NULLIF(r.props->>'load_number', '') AS load_number,
           COALESCE(
             NULLIF(r.props->>'tractor_plate', ''),
             NULLIF(r.props->>'trailer_plate', ''),
             NULLIF(r.props->>'vehicle_plate', '')
           ) AS vehicle_license_plate,
           NULL::numeric AS settlement_amount,
           NULL::text AS settlement_status
         FROM collection_records r
         JOIN data_collections loads
           ON loads.id = r.collection_id
          AND loads.company_id = r.company_id
          AND LOWER(loads.name) = 'loads'
         LEFT JOIN LATERAL (
           SELECT COALESCE(NULLIF(stop.props->>'address', ''), stop.props->>'location_name') AS address
           FROM jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(r.props->'stops') = 'array'
               THEN r.props->'stops' ELSE '[]'::jsonb END
           ) WITH ORDINALITY AS stop_refs(stop_id, position)
           JOIN collection_records stop
             ON stop.id::text = stop_refs.stop_id AND stop.company_id = r.company_id
           JOIN data_collections stop_collection
             ON stop_collection.id = stop.collection_id
            AND stop_collection.company_id = r.company_id
            AND LOWER(stop_collection.name) = 'stops'
           WHERE stop.props->>'stop_type' = 'pickup'
           ORDER BY stop_refs.position
           LIMIT 1
         ) pickup ON TRUE
         LEFT JOIN LATERAL (
           SELECT COALESCE(NULLIF(stop.props->>'address', ''), stop.props->>'location_name') AS address
           FROM jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(r.props->'stops') = 'array'
               THEN r.props->'stops' ELSE '[]'::jsonb END
           ) WITH ORDINALITY AS stop_refs(stop_id, position)
           JOIN collection_records stop
             ON stop.id::text = stop_refs.stop_id AND stop.company_id = r.company_id
           JOIN data_collections stop_collection
             ON stop_collection.id = stop.collection_id
            AND stop_collection.company_id = r.company_id
            AND LOWER(stop_collection.name) = 'stops'
           WHERE stop.props->>'stop_type' = 'delivery'
           ORDER BY stop_refs.position DESC
           LIMIT 1
         ) delivery ON TRUE
         WHERE r.company_id = $1
           AND r.props->>'status' IN ('delivered', 'completed')
       ) history
       ORDER BY archived_at DESC`,
      [companyId],
    );
    return rows;
  }
}

export const marketplaceRepository = new MarketplaceRepository();

// ── Archive log type ──────────────────────────────────────────────────────────

export interface ArchiveLog {
  id: string;
  shipment_id: string;
  company_id: string;
  carrier_company_id: string | null;
  pickup_address: string;
  delivery_address: string;
  cargo_type: string | null;
  cargo_weight_kg: number | null;
  final_status: string;
  cmr_document_url: string | null;
  final_rate_eur: number | null;
  archived_at: Date;
  driver_first_name: string | null;
  driver_last_name: string | null;
  driver_name?: string | null;
  load_number?: string | null;
  vehicle_license_plate: string | null;
  settlement_amount: number | null;
  settlement_status: string | null;
}
