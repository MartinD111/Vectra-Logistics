import { AppError } from '../../core/errors/AppError';
import type { PoolClient } from 'pg';
import { invoicingService } from '../billing/invoicing.service';
import { recordsRepository } from '../records/records.repository';
import type { CollectionRecordRow } from '../records/records.types';

export function relationIds(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.filter((id): id is string => typeof id === 'string' && id.trim() !== '').map((id) => id.trim()))];
}

export const CREDIT_ACTIVE_STATUSES = new Set(['assigned', 'dispatched', 'in_transit']);

async function relatedRecord(
  id: string,
  companyId: string,
  collectionName: string,
  client?: PoolClient,
): Promise<CollectionRecordRow> {
  let record: CollectionRecordRow | null;
  if (client) {
    const { rows } = await client.query<CollectionRecordRow>(
      `SELECT r.* FROM collection_records r
       JOIN data_collections c ON c.id = r.collection_id AND c.company_id = r.company_id
       WHERE r.id = $1 AND r.company_id = $2 AND lower(c.name) = $3`,
      [id, companyId, collectionName],
    );
    record = rows[0] ?? null;
  } else {
    record = await recordsRepository.findRecord(id, companyId);
    const collection = record ? await recordsRepository.findCollection(record.collection_id, companyId) : null;
    if (collection?.name.toLowerCase() !== collectionName) record = null;
  }
  if (!record) {
    throw new AppError(404, `${collectionName === 'loads' ? 'Load' : 'Shipment'} not found`);
  }
  return record;
}

export function loadCreditAmount(props: Record<string, unknown>): number {
  const value = props.agreed_rate ?? props.offered_rate_eur ?? 0;
  if (value === null || value === '') return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new AppError(400, 'Load rate must be a non-negative number');
  return parsed;
}

/** Resolve dispatch relationships here; the existing invoicing guard owns every credit decision. */
export async function assertLoadCredit(
  companyId: string,
  props: Record<string, unknown>,
  options: { requireClient?: boolean; extraShipments?: CollectionRecordRow[]; client?: PoolClient } = {},
): Promise<void> {
  const charges = new Map<string, number>();
  const loadClients = relationIds(props.client);
  for (const id of loadClients) charges.set(id, loadCreditAmount(props));
  const shipmentCharges = new Map<string, number>();
  const shipments = new Map((options.extraShipments ?? []).map((shipment) => [shipment.id, shipment]));
  for (const id of relationIds(props.shipments)) {
    if (!shipments.has(id)) shipments.set(id, await relatedRecord(id, companyId, 'shipments', options.client));
  }
  for (const shipment of shipments.values()) {
    const clients = relationIds(shipment.props.client);
    for (const id of clients.length ? clients : loadClients) {
      shipmentCharges.set(id, (shipmentCharges.get(id) ?? 0) + loadCreditAmount(shipment.props));
    }
  }
  for (const [id, charge] of shipmentCharges) charges.set(id, Math.max(charges.get(id) ?? 0, charge));
  if (options.requireClient && charges.size === 0) {
    throw new AppError(403, 'Assignment blocked because client credit data could not be verified.',
      'credit_data_unavailable', { field: 'client' });
  }
  for (const [clientId, charge] of charges) {
    await invoicingService.assertCreditOk(clientId, companyId, charge, options.client);
  }
}

export async function assertRecordAssignmentCredit(
  companyId: string,
  collectionName: string,
  props: Record<string, unknown>,
  recordId?: string,
): Promise<void> {
  const name = collectionName.toLowerCase();
  if (name === 'loads' && CREDIT_ACTIVE_STATUSES.has(String(props.status))) {
    await assertLoadCredit(companyId, props, { requireClient: true });
  } else if (name === 'shipments') {
    const loadIds = relationIds(props.load);
    if (loadIds.length > 1) throw new AppError(400, 'A shipment can belong to only one load');
    if (loadIds.length) {
      const load = await relatedRecord(loadIds[0], companyId, 'loads');
      await assertLoadCredit(companyId, load.props, {
        extraShipments: [{ id: recordId ?? '__pending__', props } as CollectionRecordRow],
        requireClient: CREDIT_ACTIVE_STATUSES.has(String(load.props.status))
          || CREDIT_ACTIVE_STATUSES.has(String(props.status)),
      });
    } else if (CREDIT_ACTIVE_STATUSES.has(String(props.status))) {
      await assertLoadCredit(companyId, props, { requireClient: true });
    }
  }
}
