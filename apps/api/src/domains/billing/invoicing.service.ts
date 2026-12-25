// CRM + invoicing pipeline (Phase 6). Clients carry credit limits that gate
// assignment (403 when a new load would push them over); invoices are
// auto-drafted the moment a POD lands (shipment delivered) with the Smart-VAT
// treatment applied, then human-approved on the dashboard. Approving an
// invoice adds it to the client's outstanding balance; marking it paid
// releases it — that's the quote-to-cash loop the guardrail reads from.
//
// (billing.service.ts in this folder is an older, uncalled driver-settlement
// stub kept as-is; this service owns the Phase 6 surface.)

import { z } from 'zod';
import { db } from '../../core/db';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../core/db/transaction';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordEvent } from '../../core/events/activityLog';
import { createDurableEventEnvelope, insertDurableEvent } from '../../core/events/outbox';
import { billingRepository, ClientRecord, InvoiceRecord } from './billing.repository';
import { evaluateVat, toIso2, VatResult } from './vat.service';

export const CreateClientSchema = z.object({
  name: z.string().min(1).max(160),
  country: z.string().min(2).max(2),
  vat_id: z.string().max(20).nullable().optional(),
  email: z.string().email().max(200).nullable().optional(),
  credit_limit: z.number().min(0).max(10_000_000).optional(),
  default_rate_eur: z.number().min(0).max(1_000_000).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const UpdateClientSchema = CreateClientSchema.partial();

export const EvaluateVatSchema = z.object({
  client_country: z.string().min(2).max(40),
  client_vat_id: z.string().max(20).nullable().optional(),
  /** Optional override; defaults to the tenant company's country. */
  supplier_country: z.string().min(2).max(40).optional(),
});

const DEFAULT_RATE_EUR = 850; // fallback when neither the POD nor the client carries a rate
const DUE_DAYS = 30;

export const WaiveInvoiceSchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

const INVOICE_STATUSES = new Set(['draft', 'approved', 'disputed', 'paid', 'waived', 'void']);

function finiteMoney(value: unknown): value is number | string {
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
}

function creditDataUnavailable(field: string): AppError {
  return new AppError(403, 'Assignment blocked because client credit data could not be verified.',
    'credit_data_unavailable', { field });
}

class InvoicingService {
  // ── Clients (CRM) ──
  listClients(companyId: string): Promise<ClientRecord[]> {
    return billingRepository.listClients(companyId);
  }

  async createClient(companyId: string, body: unknown): Promise<ClientRecord> {
    const parsed = CreateClientSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const d = parsed.data;
    return billingRepository.createClient(companyId, {
      name: d.name, country: d.country.toUpperCase(), vat_id: d.vat_id ?? null,
      email: d.email ?? null, credit_limit: d.credit_limit ?? 10000,
      default_rate_eur: d.default_rate_eur ?? null, notes: d.notes ?? null,
    });
  }

  async updateClient(id: string, companyId: string, body: unknown): Promise<ClientRecord> {
    const parsed = UpdateClientSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const patch = { ...parsed.data, country: parsed.data.country?.toUpperCase() };
    const updated = await billingRepository.updateClient(id, companyId, patch);
    if (!updated) throw new AppError(404, 'Client not found');
    return updated;
  }

  /**
   * Credit-limit guardrail: throws 403 when assigning a load worth `amount`
   * would push the client past their limit. Call sites: POD/load assignment.
   */
  async assertCreditOk(
    clientId: string,
    companyId: string,
    amount: number,
    transactionClient?: PoolClient,
  ): Promise<ClientRecord> {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new AppError(400, 'Assignment amount must be a non-negative number');
    }
    const client = await billingRepository.findCreditClient(clientId, companyId, transactionClient);
    if (!client) throw creditDataUnavailable('client');
    if (!finiteMoney(client.credit_limit) || Number(client.credit_limit) < 0) {
      throw creditDataUnavailable('credit_limit');
    }
    if (!finiteMoney(client.outstanding_balance) || Number(client.outstanding_balance) < 0) {
      throw creditDataUnavailable('outstanding_balance');
    }
    if (client.default_rate_eur !== null
      && (!finiteMoney(client.default_rate_eur) || Number(client.default_rate_eur) < 0)) {
      throw creditDataUnavailable('default_rate_eur');
    }

    const invoices = await billingRepository.listCreditInvoices(clientId, companyId, transactionClient);
    let overdueCount = 0;
    for (const invoice of invoices) {
      if (!invoice.status || !INVOICE_STATUSES.has(invoice.status)) {
        throw creditDataUnavailable('invoice_status');
      }
      if (invoice.status === 'approved' || invoice.status === 'disputed') {
        if (invoice.due_at === null) throw creditDataUnavailable('invoice_due_at');
        if (!finiteMoney(invoice.amount_total) || Number(invoice.amount_total) < 0) {
          throw creditDataUnavailable('invoice_amount_total');
        }
        if (invoice.is_overdue === null) throw creditDataUnavailable('invoice_due_at');
        if (invoice.is_overdue) overdueCount += 1;
      }
    }

    if (overdueCount > 0) {
      throw new AppError(403, 'Assignment blocked because the client has overdue invoices.',
        'credit_overdue', { overdue_count: overdueCount });
    }

    const effectiveAmount = amount > 0 ? amount : Number(client.default_rate_eur ?? 0);
    const outstanding = Number(client.outstanding_balance);
    const creditLimit = Number(client.credit_limit);
    if (!Number.isFinite(outstanding + effectiveAmount)) throw creditDataUnavailable('outstanding_balance');
    if (outstanding + effectiveAmount > creditLimit) {
      throw new AppError(403, 'Assignment blocked because the client credit limit would be exceeded.',
        'credit_limit_exceeded', {
          outstanding_balance: outstanding,
          proposed_amount: effectiveAmount,
          credit_limit: creditLimit,
      });
    }
    const verifiedClient = await billingRepository.findClient(clientId, companyId, transactionClient);
    if (!verifiedClient) throw creditDataUnavailable('client');
    return verifiedClient;
  }

  async waiveInvoice(id: string, companyId: string, actorId: string | null, body: unknown): Promise<InvoiceRecord> {
    const parsed = WaiveInvoiceSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (!actorId) throw new AppError(403, 'An authenticated tenant administrator is required.');

    return withTransaction(async (client) => {
      const invoice = await billingRepository.lockInvoiceForWaiver(client, id, companyId);
      if (!invoice) throw new AppError(404, 'Invoice not found');
      if (invoice.status !== 'approved' && invoice.status !== 'disputed') {
        throw new AppError(409, 'Only approved or disputed unpaid invoices can be waived.');
      }
      if (!invoice.client_id || !Number.isFinite(invoice.amount_total) || invoice.amount_total < 0) {
        throw new AppError(409, 'Invoice client or balance data could not be verified.');
      }

      const clientRow = await billingRepository.lockClientForWaiver(client, invoice.client_id, companyId);
      if (!clientRow || !finiteMoney(clientRow.outstanding_balance)) {
        throw new AppError(409, 'Invoice client or balance data could not be verified.');
      }
      if (Number(clientRow.outstanding_balance) < invoice.amount_total) {
        throw new AppError(409, 'Invoice balance does not match the client outstanding balance.');
      }

      const waived = await billingRepository.markInvoiceWaived(
        client, id, companyId, actorId, parsed.data.reason,
      );
      if (!waived) throw new AppError(409, 'Invoice is no longer eligible for waiver.');
      const balanceUpdated = await billingRepository.decrementClientBalanceForWaiver(
        client, invoice.client_id, companyId, invoice.amount_total,
      );
      if (!balanceUpdated) throw new AppError(409, 'Invoice balance does not match the client outstanding balance.');

      await insertDurableEvent(client, createDurableEventEnvelope({
        eventName: 'credit.invoice.waived',
        tenantId: companyId,
        actorId,
        objectType: 'invoice',
        objectId: id,
        payloadVersion: 1,
        payload: { waiver_reason: parsed.data.reason },
      }));
      return waived;
    });
  }

  // ── Smart VAT ──
  async evaluateVatFor(companyId: string, body: unknown): Promise<VatResult> {
    const parsed = EvaluateVatSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const supplier = parsed.data.supplier_country ?? await this.supplierCountry(companyId);
    return evaluateVat({
      supplier_country: supplier,
      client_country: parsed.data.client_country,
      client_vat_id: parsed.data.client_vat_id,
    });
  }

  private async supplierCountry(companyId: string): Promise<string> {
    const { rows } = await db.query<{ country: string | null }>(
      `SELECT country FROM companies WHERE id = $1`, [companyId]);
    return toIso2(rows[0]?.country, 'SI');
  }

  // ── Invoices ──
  listInvoices(companyId: string): Promise<InvoiceRecord[]> {
    return billingRepository.listInvoices(companyId);
  }

  /**
   * The Phase 6 trigger: called from the POD pipeline the moment a delivery is
   * confirmed. Pulls the agreed rate (POD → client default → fallback),
   * applies the VAT matrix, attaches the POD, and drafts the invoice for
   * dashboard approval. Never throws into the POD happy path.
   */
  async autoDraftInvoice(input: {
    companyId: string; clientId: string; podRequestId: string;
    label: string; agreedRateEur: number | null; podUrl: string | null;
  }): Promise<InvoiceRecord | null> {
    try {
      const supplier = await this.supplierCountry(input.companyId);
      const { invoice, created, clientName, vatTreatment } = await withTransaction(async (tx) => {
        const existing = await billingRepository.findInvoiceByPodRequest(input.podRequestId, input.companyId, tx);
        if (existing) {
          return { invoice: existing, created: false, clientName: '', vatTreatment: existing.vat_treatment };
        }
        const client = await billingRepository.findClient(input.clientId, input.companyId, tx);
        if (!client) return { invoice: null, created: false, clientName: '', vatTreatment: '' };

        const net = input.agreedRateEur ?? client.default_rate_eur ?? DEFAULT_RATE_EUR;
        const vat = evaluateVat({
          supplier_country: supplier,
          client_country: client.country,
          client_vat_id: client.vat_id,
        });
        const vatAmount = Math.round(net * vat.rate) / 100;
        const dueAt = new Date(Date.now() + DUE_DAYS * 86400_000).toISOString().slice(0, 10);
        const number = await billingRepository.nextNumberTx(tx, input.companyId);
        const drafted = await billingRepository.createInvoice({
          companyId: input.companyId, clientId: client.id, podRequestId: input.podRequestId,
          number,
          description: `Transport — ${input.label}`,
          amountNet: net, vatTreatment: vat.treatment, vatRate: vat.rate,
          vatAmount, amountTotal: net + vatAmount, vatNote: vat.note,
          podUrl: input.podUrl, dueAt,
        }, tx);
        await insertDurableEvent(tx, createDurableEventEnvelope({
          eventName: 'invoice.drafted',
          tenantId: input.companyId,
          actorId: null,
          objectType: 'invoice',
          objectId: drafted.id,
          payloadVersion: 1,
          payload: { number: drafted.number, client: client.name, total: drafted.amount_total, vat: vat.treatment },
        }));
        return { invoice: drafted, created: true, clientName: client.name, vatTreatment: vat.treatment };
      });
      if (!invoice) return null;
      if (created) {
        emitToRoom(`company:${input.companyId}`, 'invoice:new', invoice);
        await recordEvent({
          tenantId: input.companyId, verb: 'invoice.drafted',
          objectType: 'invoice', objectId: invoice.id,
          payload: { number: invoice.number, client: clientName, total: invoice.amount_total, vat: vatTreatment },
        }).catch(() => undefined);
      }
      return invoice;
    } catch (err) {
      console.error('[billing] autoDraftInvoice failed', (err as Error).message);
      return null;
    }
  }

  /** Approve a draft atomically with client balance increment and durable audit. */
  async approveInvoice(id: string, companyId: string, userId: string | null): Promise<InvoiceRecord> {
    const invoice = await withTransaction(async (tx) => {
      const approved = await billingRepository.transition(id, companyId, 'draft', 'approved', 'approved_at', tx);
      if (!approved) throw new AppError(409, 'Invoice is not in draft state.');
      if (approved.client_id) {
        const updatedClient = await billingRepository.adjustBalance(approved.client_id, companyId, approved.amount_total, tx);
        if (!updatedClient) throw new AppError(409, 'Invoice client balance could not be updated.');
      }
      await insertDurableEvent(tx, createDurableEventEnvelope({
        eventName: 'invoice.approved',
        tenantId: companyId,
        actorId: userId,
        objectType: 'invoice',
        objectId: id,
        payloadVersion: 1,
        payload: { number: approved.number, amount_total: approved.amount_total },
      }));
      return approved;
    });
    emitToRoom(`company:${companyId}`, 'invoice:updated', invoice);
    await recordEvent({
      tenantId: companyId, actorId: userId, verb: 'invoice.approved',
      objectType: 'invoice', objectId: id, payload: { number: invoice.number },
    }).catch(() => undefined);
    return invoice;
  }

  /** Mark paid atomically with client balance release and durable audit. */
  async markPaid(id: string, companyId: string, userId: string | null): Promise<InvoiceRecord> {
    const invoice = await withTransaction(async (tx) => {
      const paid = await billingRepository.settleInvoice(id, companyId, tx);
      if (!paid) throw new AppError(409, 'Only approved or disputed invoices can be marked paid.');
      if (paid.client_id) {
        const updatedClient = await billingRepository.adjustBalance(paid.client_id, companyId, -paid.amount_total, tx);
        if (!updatedClient) throw new AppError(409, 'Invoice client balance could not be updated.');
      }
      await insertDurableEvent(tx, createDurableEventEnvelope({
        eventName: 'invoice.paid',
        tenantId: companyId,
        actorId: userId,
        objectType: 'invoice',
        objectId: id,
        payloadVersion: 1,
        payload: { number: paid.number, amount_total: paid.amount_total },
      }));
      return paid;
    });
    emitToRoom(`company:${companyId}`, 'invoice:updated', invoice);
    await recordEvent({
      tenantId: companyId, actorId: userId, verb: 'invoice.paid',
      objectType: 'invoice', objectId: id, payload: { number: invoice.number },
    }).catch(() => undefined);
    return invoice;
  }
}

export const invoicingService = new InvoicingService();
