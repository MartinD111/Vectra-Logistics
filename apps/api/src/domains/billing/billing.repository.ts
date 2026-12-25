import { db } from '../../core/db';
import type { PoolClient } from 'pg';

type QueryExecutor = Pick<PoolClient, 'query'>;

export interface CreditClientFacts {
  id: string;
  company_id: string;
  credit_limit: number | string | null;
  outstanding_balance: number | string | null;
  default_rate_eur: number | string | null;
}

export interface CreditInvoiceFacts {
  status: string | null;
  due_at: Date | string | null;
  is_overdue: boolean | null;
  amount_total: number | string | null;
}

export interface ClientRecord {
  id: string;
  company_id: string;
  name: string;
  country: string;
  vat_id: string | null;
  email: string | null;
  credit_limit: number;
  outstanding_balance: number;
  default_rate_eur: number | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface InvoiceRecord {
  id: string;
  company_id: string;
  client_id: string | null;
  pod_request_id: string | null;
  number: string;
  description: string;
  amount_net: number;
  vat_treatment: string;
  vat_rate: number;
  vat_amount: number;
  amount_total: number;
  vat_note: string | null;
  currency: string;
  status: string; // draft | approved | paid | void
  pod_url: string | null;
  issued_at: string;
  due_at: string | null;
  approved_at: Date | null;
  paid_at: Date | null;
  waived_at?: Date | null;
  waived_by?: string | null;
  waiver_reason?: string | null;
  load_id?: string | null;
  edi_transaction_id?: string | null;
  freight_charge?: number;
  fuel_surcharge?: number;
  accessorial_charges?: unknown;
  line_items?: unknown;
  carrier_scac?: string | null;
  bill_to_name?: string | null;
  bill_to_address?: string | null;
  payment_terms?: string | null;
  created_at: Date;
  updated_at: Date;
}

// NUMERIC comes back as strings from pg — coerce the money fields.
function numClient(r: ClientRecord): ClientRecord {
  return {
    ...r,
    credit_limit: Number(r.credit_limit),
    outstanding_balance: Number(r.outstanding_balance),
    default_rate_eur: r.default_rate_eur == null ? null : Number(r.default_rate_eur),
  };
}
function numInvoice(r: InvoiceRecord): InvoiceRecord {
  return {
    ...r,
    amount_net: Number(r.amount_net),
    vat_rate: Number(r.vat_rate),
    vat_amount: Number(r.vat_amount),
    amount_total: Number(r.amount_total),
  };
}

class BillingRepository {
  // ── Clients ──
  async listClients(companyId: string): Promise<ClientRecord[]> {
    const { rows } = await db.query<ClientRecord>(
      `SELECT * FROM clients WHERE company_id = $1 ORDER BY name ASC`, [companyId]);
    return rows.map(numClient);
  }

  async findClient(
    id: string,
    companyId: string,
    executor: QueryExecutor = db,
  ): Promise<ClientRecord | null> {
    const { rows } = await executor.query<ClientRecord>(
      `SELECT * FROM clients WHERE id = $1 AND company_id = $2`, [id, companyId]);
    return rows[0] ? numClient(rows[0]) : null;
  }

  async findCreditClient(
    id: string,
    companyId: string,
    executor: QueryExecutor = db,
  ): Promise<CreditClientFacts | null> {
    const { rows } = await executor.query<CreditClientFacts>(
      `SELECT id, company_id, credit_limit, outstanding_balance, default_rate_eur
       FROM clients WHERE id = $1 AND company_id = $2`,
      [id, companyId],
    );
    return rows[0] ?? null;
  }

  async listCreditInvoices(
    id: string,
    companyId: string,
    executor: QueryExecutor = db,
  ): Promise<CreditInvoiceFacts[]> {
    const { rows } = await executor.query<CreditInvoiceFacts>(
      `SELECT status, due_at, due_at < CURRENT_DATE AS is_overdue, amount_total
       FROM invoices WHERE client_id = $1 AND company_id = $2`,
      [id, companyId],
    );
    return rows;
  }

  async createClient(companyId: string, d: {
    name: string; country: string; vat_id: string | null; email: string | null;
    credit_limit: number; default_rate_eur: number | null; notes: string | null;
  }): Promise<ClientRecord> {
    const { rows } = await db.query<ClientRecord>(
      `INSERT INTO clients (company_id, name, country, vat_id, email, credit_limit, default_rate_eur, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [companyId, d.name, d.country, d.vat_id, d.email, d.credit_limit, d.default_rate_eur, d.notes]);
    return numClient(rows[0]);
  }

  async updateClient(id: string, companyId: string, patch: Partial<{
    name: string; country: string; vat_id: string | null; email: string | null;
    credit_limit: number; default_rate_eur: number | null; notes: string | null;
  }>): Promise<ClientRecord | null> {
    const sets: string[] = [];
    const params: unknown[] = [id, companyId];
    for (const [col, val] of Object.entries(patch)) {
      if (val === undefined) continue;
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    }
    if (sets.length === 0) return this.findClient(id, companyId);
    sets.push('updated_at = NOW()');
    const { rows } = await db.query<ClientRecord>(
      `UPDATE clients SET ${sets.join(', ')} WHERE id = $1 AND company_id = $2 RETURNING *`, params);
    return rows[0] ? numClient(rows[0]) : null;
  }

  /** Atomic balance adjustment (positive = owes more). */
  async adjustBalance(
    id: string,
    companyId: string,
    delta: number,
    executor: QueryExecutor = db,
  ): Promise<ClientRecord | null> {
    const { rows } = await executor.query<ClientRecord>(
      `UPDATE clients SET outstanding_balance = outstanding_balance + $3, updated_at = NOW()
       WHERE id = $1 AND company_id = $2 RETURNING *`,
      [id, companyId, delta]);
    return rows[0] ? numClient(rows[0]) : null;
  }

  // ── Invoices ──
  async listInvoices(companyId: string): Promise<InvoiceRecord[]> {
    const { rows } = await db.query<InvoiceRecord>(
      `SELECT * FROM invoices WHERE company_id = $1 AND status <> 'void'
       ORDER BY created_at DESC LIMIT 200`, [companyId]);
    return rows.map(numInvoice);
  }

  async findInvoice(id: string, companyId: string): Promise<InvoiceRecord | null> {
    const { rows } = await db.query<InvoiceRecord>(
      `SELECT * FROM invoices WHERE id = $1 AND company_id = $2`, [id, companyId]);
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async nextNumberTx(client: PoolClient, companyId: string): Promise<string> {
    const year = new Date().getFullYear();
    const pattern = `^INV-${year}-([0-9]+)$`;
    const { rows } = await client.query<{ last_seq: number }>(
      `INSERT INTO invoice_number_counters (company_id, year, last_seq, updated_at)
       VALUES (
         $1,
         $2::integer,
         COALESCE(
           (SELECT MAX(NULLIF(substring(number FROM $4), '')::int)
            FROM invoices WHERE company_id = $1 AND number LIKE $3),
           0
         ) + 1,
         NOW()
       )
       ON CONFLICT (company_id, year)
       DO UPDATE SET last_seq = invoice_number_counters.last_seq + 1, updated_at = NOW()
       RETURNING last_seq`,
      [companyId, year, `INV-${year}-%`, pattern],
    );
    return `INV-${year}-${String(rows[0].last_seq).padStart(4, '0')}`;
  }

  async nextNumber(companyId: string): Promise<string> {
    const year = new Date().getFullYear();
    const pattern = `^INV-${year}-([0-9]+)$`;
    const { rows } = await db.query<{ last_seq: number }>(
      `INSERT INTO invoice_number_counters (company_id, year, last_seq, updated_at)
       VALUES (
         $1,
         $2::integer,
         COALESCE(
           (SELECT MAX(NULLIF(substring(number FROM $4), '')::int)
            FROM invoices WHERE company_id = $1 AND number LIKE $3),
           0
         ) + 1,
         NOW()
       )
       ON CONFLICT (company_id, year)
       DO UPDATE SET last_seq = invoice_number_counters.last_seq + 1, updated_at = NOW()
       RETURNING last_seq`,
      [companyId, year, `INV-${year}-%`, pattern],
    );
    return `INV-${year}-${String(rows[0].last_seq).padStart(4, '0')}`;
  }

  async findInvoiceByPodRequest(
    podRequestId: string,
    companyId: string,
    executor: QueryExecutor = db,
  ): Promise<InvoiceRecord | null> {
    const { rows } = await executor.query<InvoiceRecord>(
      `SELECT * FROM invoices WHERE pod_request_id = $1 AND company_id = $2 LIMIT 1`,
      [podRequestId, companyId],
    );
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async findInvoiceByLoad(loadId: string, companyId: string): Promise<InvoiceRecord | null> {
    const { rows } = await db.query<InvoiceRecord>(
      `SELECT * FROM invoices WHERE load_id = $1 AND company_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [loadId, companyId]
    );
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async createInvoice(d: {
    companyId: string; clientId: string | null; podRequestId: string | null;
    number: string; description: string; amountNet: number;
    vatTreatment: string; vatRate: number; vatAmount: number; amountTotal: number;
    vatNote: string | null; podUrl: string | null; dueAt: string | null;
    loadId?: string | null; ediTransactionId?: string | null;
    freightCharge?: number; fuelSurcharge?: number; accessorialCharges?: unknown;
    lineItems?: unknown; carrierScac?: string | null; billToName?: string | null;
    billToAddress?: string | null; paymentTerms?: string | null;
  }, executor: QueryExecutor = db): Promise<InvoiceRecord> {
    const { rows } = await executor.query<InvoiceRecord>(
      `INSERT INTO invoices (company_id, client_id, pod_request_id, number, description,
         amount_net, vat_treatment, vat_rate, vat_amount, amount_total, vat_note, pod_url, due_at,
         load_id, edi_transaction_id, freight_charge, fuel_surcharge, accessorial_charges,
         line_items, carrier_scac, bill_to_name, bill_to_address, payment_terms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING *`,
      [d.companyId, d.clientId, d.podRequestId, d.number, d.description,
       d.amountNet, d.vatTreatment, d.vatRate, d.vatAmount, d.amountTotal, d.vatNote, d.podUrl, d.dueAt,
       d.loadId ?? null, d.ediTransactionId ?? null, d.freightCharge ?? 0, d.fuelSurcharge ?? 0,
       JSON.stringify(d.accessorialCharges || []), JSON.stringify(d.lineItems || []),
       d.carrierScac ?? null, d.billToName ?? null, d.billToAddress ?? null, d.paymentTerms ?? 'PP']);
    return numInvoice(rows[0]);
  }

  /** Guarded status transition; returns null when the current status doesn't match. */
  async transition(
    id: string,
    companyId: string,
    from: string,
    to: string,
    stampCol: 'approved_at' | 'paid_at',
    executor: QueryExecutor = db,
  ): Promise<InvoiceRecord | null> {
    const { rows } = await executor.query<InvoiceRecord>(
      `UPDATE invoices SET status = $4, ${stampCol} = NOW(), updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND status = $3 RETURNING *`,
      [id, companyId, from, to]);
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async settleInvoice(
    id: string,
    companyId: string,
    executor: QueryExecutor = db,
  ): Promise<InvoiceRecord | null> {
    const { rows } = await executor.query<InvoiceRecord>(
      `UPDATE invoices SET status = 'paid', paid_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND status IN ('approved', 'disputed')
       RETURNING *`,
      [id, companyId],
    );
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async lockInvoiceForWaiver(client: PoolClient, id: string, companyId: string): Promise<InvoiceRecord | null> {
    const { rows } = await client.query<InvoiceRecord>(
      `SELECT * FROM invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [id, companyId],
    );
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async lockClientForWaiver(
    client: PoolClient,
    id: string,
    companyId: string,
  ): Promise<{ id: string; outstanding_balance: number | string | null } | null> {
    const { rows } = await client.query<{ id: string; outstanding_balance: number | string | null }>(
      `SELECT id, outstanding_balance FROM clients
       WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [id, companyId],
    );
    return rows[0] ?? null;
  }

  async markInvoiceWaived(
    client: PoolClient,
    id: string,
    companyId: string,
    actorId: string,
    reason: string,
  ): Promise<InvoiceRecord | null> {
    const { rows } = await client.query<InvoiceRecord>(
      `UPDATE invoices
       SET status = 'waived', waived_at = NOW(), waived_by = $3, waiver_reason = $4, updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND status IN ('approved', 'disputed')
       RETURNING *`,
      [id, companyId, actorId, reason],
    );
    return rows[0] ? numInvoice(rows[0]) : null;
  }

  async decrementClientBalanceForWaiver(
    client: PoolClient,
    id: string,
    companyId: string,
    amount: number,
  ): Promise<boolean> {
    const { rows } = await client.query<{ id: string }>(
      `UPDATE clients
       SET outstanding_balance = outstanding_balance - $3, updated_at = NOW()
       WHERE id = $1 AND company_id = $2 AND outstanding_balance >= $3
       RETURNING id`,
      [id, companyId, amount],
    );
    return rows.length === 1;
  }
}

export const billingRepository = new BillingRepository();
