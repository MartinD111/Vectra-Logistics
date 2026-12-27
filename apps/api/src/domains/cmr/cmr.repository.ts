import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import type {
  CmrDocumentRow,
  CmrNumberAllocation,
  InsertCmrDocumentRecord,
  ListCmrDocumentsFilters,
} from './cmr.types';

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

class CmrRepository {
  async listDocuments(
    companyId: string,
    filters: ListCmrDocumentsFilters,
  ): Promise<CmrDocumentRow[]> {
    const clauses: string[] = ['company_id = $1::uuid'];
    const params: unknown[] = [companyId];

    if (filters.q) {
      params.push(`%${escapeLikePattern(filters.q)}%`);
      const p = `$${params.length}`;
      clauses.push(
        `(cmr_number ILIKE ${p} ESCAPE '\\' OR COALESCE(consignee_summary, '') ILIKE ${p} ESCAPE '\\' OR COALESCE(operator_name, '') ILIKE ${p} ESCAPE '\\')`,
      );
    }

    if (filters.cargo_type) {
      params.push(filters.cargo_type);
      clauses.push(`cargo_type = $${params.length}`);
    }

    if (filters.operator_name) {
      params.push(`%${escapeLikePattern(filters.operator_name)}%`);
      clauses.push(`COALESCE(operator_name, '') ILIKE $${params.length} ESCAPE '\\'`);
    }

    if (filters.load_id) {
      params.push(filters.load_id);
      clauses.push(`load_id = $${params.length}::uuid`);
    }

    if (filters.shipment_id) {
      params.push(filters.shipment_id);
      clauses.push(`shipment_id = $${params.length}::uuid`);
    }

    params.push(filters.limit, filters.offset);
    const limitParam = `$${params.length - 1}`;
    const offsetParam = `$${params.length}`;

    const { rows } = await db.query<CmrDocumentRow>(
      `SELECT id, company_id, created_by, cmr_number, operator_name, cargo_type,
              consignee_summary, goods_count, load_id, shipment_id, metadata,
              file_path, file_name, size_bytes, sha256, created_at
       FROM cmr_documents
       WHERE ${clauses.join(' AND ')}
       ORDER BY created_at DESC, id DESC
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      params,
    );

    return rows;
  }

  async findDocumentById(id: string, companyId: string): Promise<CmrDocumentRow | null> {
    const { rows } = await db.query<CmrDocumentRow>(
      `SELECT id, company_id, created_by, cmr_number, operator_name, cargo_type,
              consignee_summary, goods_count, load_id, shipment_id, metadata,
              file_path, file_name, size_bytes, sha256, created_at
       FROM cmr_documents
       WHERE id = $1::uuid AND company_id = $2::uuid`,
      [id, companyId],
    );
    return rows[0] ?? null;
  }

  async insertDocument(input: InsertCmrDocumentRecord): Promise<CmrDocumentRow> {
    try {
      const { rows } = await db.query<CmrDocumentRow>(
        `INSERT INTO cmr_documents (
           id, company_id, created_by, cmr_number, operator_name, cargo_type,
           consignee_summary, goods_count, load_id, shipment_id, metadata,
           file_path, file_name, size_bytes, sha256
         )
         VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
           $7, $8::integer, $9::uuid, $10::uuid, $11::jsonb,
           $12, $13, $14::integer, $15
         )
         RETURNING id, company_id, created_by, cmr_number, operator_name, cargo_type,
                   consignee_summary, goods_count, load_id, shipment_id, metadata,
                   file_path, file_name, size_bytes, sha256, created_at`,
        [
          input.id,
          input.companyId,
          input.createdBy,
          input.cmrNumber,
          input.operatorName,
          input.cargoType,
          input.consigneeSummary,
          input.goodsCount,
          input.loadId,
          input.shipmentId,
          JSON.stringify(input.metadata),
          input.filePath,
          input.fileName,
          input.sizeBytes,
          input.sha256,
        ],
      );
      return rows[0];
    } catch (error) {
      const pgCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? (error as { code?: string }).code
          : undefined;
      if (pgCode === '23505') {
        throw new AppError(409, 'CMR number already exists in archive');
      }
      throw error;
    }
  }

  async deleteDocument(id: string, companyId: string): Promise<CmrDocumentRow | null> {
    const { rows } = await db.query<CmrDocumentRow>(
      `DELETE FROM cmr_documents
       WHERE id = $1::uuid AND company_id = $2::uuid
       RETURNING id, company_id, created_by, cmr_number, operator_name, cargo_type,
                 consignee_summary, goods_count, load_id, shipment_id, metadata,
                 file_path, file_name, size_bytes, sha256, created_at`,
      [id, companyId],
    );
    return rows[0] ?? null;
  }

  /**
   * Atomically allocate the next sequential CMR counter for a company.
   * Stores the next unallocated sequence (`allocated + 1`) in `next_seq` so
   * concurrent requests serialize on the row lock and never receive duplicates.
   */
  async allocateNextSequence(
    companyId: string,
    minSeq = 1,
  ): Promise<CmrNumberAllocation> {
    const { rows } = await db.query<{ next_seq: number }>(
      `INSERT INTO cmr_number_counters (company_id, next_seq, updated_at)
       VALUES ($1::uuid, $2::integer + 1, NOW())
       ON CONFLICT (company_id)
       DO UPDATE SET
         next_seq = GREATEST(cmr_number_counters.next_seq, EXCLUDED.next_seq - 1) + 1,
         updated_at = NOW()
       RETURNING next_seq`,
      [companyId, minSeq],
    );

    const nextSeq = Number(rows[0].next_seq);
    const allocatedSeq = nextSeq - 1;
    return {
      allocated_seq: allocatedSeq,
      current_seq: allocatedSeq,
      next_seq: nextSeq,
    };
  }
}

export const cmrRepository = new CmrRepository();
