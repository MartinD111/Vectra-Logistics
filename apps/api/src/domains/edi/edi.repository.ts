import { db } from '../../core/db';
import {
  CreateEdiTransactionInput,
  EdiTransactionFilters,
  EdiTransactionRow,
  EdiTransactionStatus,
  EdiAckStatus,
} from './edi.types';

export class EdiRepository {
  async createTransaction(input: CreateEdiTransactionInput): Promise<EdiTransactionRow> {
    const { rows } = await db.query<EdiTransactionRow>(
      `INSERT INTO edi_transactions (
        company_id,
        transaction_type,
        direction,
        status,
        control_number,
        sender_id,
        receiver_id,
        carrier_scac,
        load_id,
        raw_edi,
        parsed_payload,
        ack_status,
        errors
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *`,
      [
        input.company_id,
        input.transaction_type,
        input.direction,
        input.status,
        input.control_number,
        input.sender_id ?? null,
        input.receiver_id ?? null,
        input.carrier_scac ?? null,
        input.load_id ?? null,
        input.raw_edi,
        JSON.stringify(input.parsed_payload || {}),
        input.ack_status ?? 'none',
        JSON.stringify(input.errors || []),
      ]
    );

    return rows[0];
  }

  async findTransactionById(id: string, companyId: string): Promise<EdiTransactionRow | null> {
    const { rows } = await db.query<EdiTransactionRow>(
      `SELECT * FROM edi_transactions WHERE id = $1 AND company_id = $2 LIMIT 1`,
      [id, companyId]
    );
    return rows[0] || null;
  }

  async listTransactions(
    companyId: string,
    filters: EdiTransactionFilters = {}
  ): Promise<{ transactions: EdiTransactionRow[]; total: number }> {
    const conditions: string[] = ['company_id = $1'];
    const values: unknown[] = [companyId];
    let paramIndex = 2;

    if (filters.transaction_type) {
      conditions.push(`transaction_type = $${paramIndex++}`);
      values.push(filters.transaction_type);
    }
    if (filters.direction) {
      conditions.push(`direction = $${paramIndex++}`);
      values.push(filters.direction);
    }
    if (filters.status) {
      conditions.push(`status = $${paramIndex++}`);
      values.push(filters.status);
    }
    if (filters.load_id) {
      conditions.push(`load_id = $${paramIndex++}`);
      values.push(filters.load_id);
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await db.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM edi_transactions WHERE ${whereClause}`,
      values
    );
    const total = parseInt(countRes.rows[0]?.count || '0', 10);

    const limit = filters.limit || 50;
    const offset = filters.offset || 0;
    values.push(limit, offset);

    const { rows } = await db.query<EdiTransactionRow>(
      `SELECT * FROM edi_transactions
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${paramIndex++} OFFSET $${paramIndex++}`,
      values
    );

    return { transactions: rows, total };
  }

  async updateTransactionStatus(
    id: string,
    companyId: string,
    status: EdiTransactionStatus,
    ackStatus?: EdiAckStatus,
    errors?: unknown[]
  ): Promise<EdiTransactionRow | null> {
    const updates: string[] = ['status = $3', 'updated_at = NOW()'];
    const values: unknown[] = [id, companyId, status];
    let paramIndex = 4;

    if (ackStatus !== undefined) {
      updates.push(`ack_status = $${paramIndex++}`);
      values.push(ackStatus);
    }
    if (errors !== undefined) {
      updates.push(`errors = $${paramIndex++}`);
      values.push(JSON.stringify(errors));
    }

    const { rows } = await db.query<EdiTransactionRow>(
      `UPDATE edi_transactions
       SET ${updates.join(', ')}
       WHERE id = $1 AND company_id = $2
       RETURNING *`,
      values
    );

    return rows[0] || null;
  }
}

export const ediRepository = new EdiRepository();
