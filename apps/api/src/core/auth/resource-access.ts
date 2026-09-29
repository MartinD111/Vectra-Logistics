import { db } from '../db';

export interface ResourceUser {
  id: string;
  company_id: string | null;
}

export function isResourceId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Private shipment events are visible to the owner and contracted companies. */
export async function canAccessShipment(user: ResourceUser, shipmentId: string): Promise<boolean> {
  if (!isResourceId(shipmentId)) return false;
  const { rows } = await db.query(
    `SELECT 1 FROM shipments s JOIN users owner ON owner.id = s.user_id
     WHERE s.id = $1 AND (s.user_id = $2 OR owner.company_id = $3 OR EXISTS (
       SELECT 1 FROM bookings b WHERE b.shipment_id = s.id
       AND b.status <> 'cancelled' AND (b.carrier_company_id = $3 OR b.shipper_company_id = $3)
     )) LIMIT 1`,
    [shipmentId, user.id, user.company_id],
  );
  return rows.length > 0;
}

export async function canAccessCapacity(user: ResourceUser, capacityId: string): Promise<boolean> {
  if (!isResourceId(capacityId)) return false;
  const { rows } = await db.query(
    `SELECT 1 FROM capacity_listings c JOIN users owner ON owner.id = c.user_id
     WHERE c.id = $1 AND (c.user_id = $2 OR owner.company_id = $3 OR EXISTS (
       SELECT 1 FROM bookings b WHERE b.capacity_listing_id = c.id
       AND b.status <> 'cancelled' AND (b.carrier_company_id = $3 OR b.shipper_company_id = $3)
     )) LIMIT 1`,
    [capacityId, user.id, user.company_id],
  );
  return rows.length > 0;
}

/** Membership alone is insufficient: old callers could self-enrol in shipment chats. */
export async function canAccessChat(user: ResourceUser, threadId: string): Promise<boolean> {
  if (!isResourceId(threadId)) return false;
  const { rows } = await db.query(
    `SELECT 1 FROM chat_threads t
     JOIN chat_thread_participants member ON member.thread_id = t.id AND member.user_id = $2
     LEFT JOIN projects p ON p.id = t.project_id
     LEFT JOIN shipments s ON s.id = t.shipment_id
     LEFT JOIN users owner ON owner.id = s.user_id
     WHERE t.id = $1 AND (
       p.company_id = $3 OR s.user_id = $2 OR owner.company_id = $3 OR EXISTS (
         SELECT 1 FROM bookings b WHERE (b.id = t.booking_id OR b.shipment_id = t.shipment_id)
         AND b.status <> 'cancelled' AND (b.carrier_company_id = $3 OR b.shipper_company_id = $3)
       )
     ) LIMIT 1`,
    [threadId, user.id, user.company_id],
  );
  return rows.length > 0;
}
