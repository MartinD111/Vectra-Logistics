import crypto, { randomUUID } from 'node:crypto';
import path from 'node:path';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { AppError } from '../../core/errors/AppError';
import { recordEvent } from '../../core/events/activityLog';
import { cmrRepository } from './cmr.repository';
import {
  CreateCmrDocumentBodySchema,
  ListCmrDocumentsQuerySchema,
  MAX_CMR_PDF_BYTES,
  NextCmrNumberBodySchema,
  UUID_PATTERN,
  type CmrDocumentPublic,
  type CmrDocumentRow,
  type CmrNumberAllocation,
} from './cmr.types';

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');

function getPrivateCmrRoot(): string {
  return path.resolve(process.cwd(), 'uploads/private-cmr');
}

function isPathInside(targetPath: string, parentDir: string): boolean {
  const rel = path.relative(parentDir, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function assertValidUuid(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new AppError(400, `Invalid ${label}`);
  }
}

function resolveCompanyPrivateDir(companyId: string): { root: string; companyDir: string } {
  assertValidUuid(companyId, 'company ID');
  const root = getPrivateCmrRoot();
  const companyDir = path.resolve(root, companyId);
  if (!isPathInside(companyDir, root)) {
    throw new AppError(403, 'Invalid company storage path');
  }
  return { root, companyDir };
}

function resolveStoredPdfPath(storedFilePath: string, companyId: string): string {
  const { root, companyDir } = resolveCompanyPrivateDir(companyId);
  const resolved = path.isAbsolute(storedFilePath)
    ? path.resolve(storedFilePath)
    : path.resolve(process.cwd(), storedFilePath);

  if (!isPathInside(resolved, root) || !isPathInside(resolved, companyDir)) {
    throw new AppError(403, 'Invalid CMR storage path');
  }
  return resolved;
}

export function isPdfMagicBytes(buffer: Buffer): boolean {
  return buffer.length >= PDF_MAGIC.length && buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC);
}

function sanitizePdfDisplayName(originalname: string | undefined, cmrNumber: string): string {
  const base = path.basename((originalname ?? '').replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\x00-\x1f\x7f"\\/;]/g, '_')
    .trim();

  const fallbackStem = cmrNumber.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'cmr';
  let name = cleaned || `${fallbackStem}.pdf`;
  if (!name.toLowerCase().endsWith('.pdf')) {
    name = `${name}.pdf`;
  }
  if (name.length > 180) {
    name = `${name.slice(0, 176)}.pdf`;
  }
  return name;
}

function toPublicDocument(row: CmrDocumentRow): CmrDocumentPublic {
  return {
    id: row.id,
    company_id: row.company_id,
    created_by: row.created_by,
    cmr_number: row.cmr_number,
    operator_name: row.operator_name,
    cargo_type: row.cargo_type,
    consignee_summary: row.consignee_summary,
    goods_count: Number(row.goods_count),
    load_id: row.load_id,
    shipment_id: row.shipment_id,
    metadata: row.metadata ?? {},
    file_name: row.file_name,
    size_bytes: Number(row.size_bytes),
    sha256: row.sha256,
    mime_type: 'application/pdf',
    download_url: `/api/v1/cmr/documents/${row.id}/download`,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

class CmrService {
  async listDocuments(companyId: string, rawQuery: unknown): Promise<CmrDocumentPublic[]> {
    assertValidUuid(companyId, 'company ID');
    const parsed = ListCmrDocumentsQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid query parameters');
    }

    const rows = await cmrRepository.listDocuments(companyId, {
      q: parsed.data.q ?? parsed.data.search,
      cargo_type: parsed.data.cargo_type,
      operator_name: parsed.data.operator_name,
      load_id: parsed.data.load_id,
      shipment_id: parsed.data.shipment_id,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });
    return rows.map(toPublicDocument);
  }

  async uploadDocument(
    companyId: string,
    userId: string | null,
    rawBody: unknown,
    file: { buffer: Buffer; originalname: string; size: number } | undefined,
  ): Promise<CmrDocumentPublic> {
    const { companyDir } = resolveCompanyPrivateDir(companyId);

    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new AppError(400, 'A PDF file is required.');
    }
    if (file.buffer.length > MAX_CMR_PDF_BYTES) {
      throw new AppError(413, 'CMR PDF must be 15 MB or smaller.');
    }
    if (!isPdfMagicBytes(file.buffer)) {
      throw new AppError(415, 'Unsupported media type: uploaded file must be a valid PDF (%PDF-).');
    }

    const parsed = CreateCmrDocumentBodySchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid CMR metadata');
    }

    const dto = parsed.data;
    const id = randomUUID();
    const diskFilename = `${id}.pdf`;
    const targetPath = path.join(companyDir, diskFilename);
    if (!isPathInside(targetPath, companyDir)) {
      throw new AppError(403, 'Invalid CMR storage path');
    }

    const storedFilePath = path.posix.join('uploads/private-cmr', companyId, diskFilename);
    const displayFileName = sanitizePdfDisplayName(file.originalname, dto.cmr_number);
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

    await mkdir(companyDir, { recursive: true });
    await writeFile(targetPath, file.buffer, { flag: 'wx', mode: 0o600 });

    let inserted: CmrDocumentRow;
    try {
      inserted = await cmrRepository.insertDocument({
        id,
        companyId,
        createdBy: userId,
        cmrNumber: dto.cmr_number,
        operatorName: dto.operator_name,
        cargoType: dto.cargo_type,
        consigneeSummary: dto.consignee_summary,
        goodsCount: dto.goods_count,
        loadId: dto.load_id,
        shipmentId: dto.shipment_id,
        metadata: dto.metadata,
        filePath: storedFilePath,
        fileName: displayFileName,
        sizeBytes: file.buffer.length,
        sha256,
      });
    } catch (error) {
      await unlink(targetPath).catch(() => undefined);
      throw error;
    }

    await recordEvent({
      tenantId: companyId,
      actorId: userId,
      verb: 'cmr.archived',
      objectType: 'cmr_document',
      objectId: inserted.id,
      payload: {
        cmr_number: inserted.cmr_number,
        cargo_type: inserted.cargo_type,
        goods_count: inserted.goods_count,
        size_bytes: inserted.size_bytes,
      },
    });

    return toPublicDocument(inserted);
  }

  async getDocumentDownload(
    id: string,
    companyId: string,
  ): Promise<{ document: CmrDocumentPublic; filePath: string; sizeBytes: number }> {
    assertValidUuid(id, 'CMR document ID');
    assertValidUuid(companyId, 'company ID');

    const row = await cmrRepository.findDocumentById(id, companyId);
    if (!row) {
      throw new AppError(404, 'CMR document not found');
    }

    const resolvedPath = resolveStoredPdfPath(row.file_path, companyId);
    let fileSize: number;
    try {
      const stats = await stat(resolvedPath);
      if (!stats.isFile()) {
        throw new AppError(404, 'CMR document file not found');
      }
      fileSize = stats.size;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(404, 'CMR document file not found');
    }

    return {
      document: toPublicDocument(row),
      filePath: resolvedPath,
      sizeBytes: fileSize,
    };
  }

  async deleteDocument(id: string, companyId: string, userId: string | null): Promise<void> {
    assertValidUuid(id, 'CMR document ID');
    assertValidUuid(companyId, 'company ID');

    const deleted = await cmrRepository.deleteDocument(id, companyId);
    if (!deleted) {
      throw new AppError(404, 'CMR document not found');
    }

    try {
      const resolvedPath = resolveStoredPdfPath(deleted.file_path, companyId);
      await unlink(resolvedPath).catch(() => undefined);
    } catch {
      // Best-effort cleanup only if stored path fails validation
    }

    await recordEvent({
      tenantId: companyId,
      actorId: userId,
      verb: 'cmr.deleted',
      objectType: 'cmr_document',
      objectId: deleted.id,
      payload: { cmr_number: deleted.cmr_number },
    });
  }

  async allocateNextNumber(companyId: string, rawBody: unknown): Promise<CmrNumberAllocation> {
    assertValidUuid(companyId, 'company ID');
    const parsed = NextCmrNumberBodySchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid sequence request');
    }
    const baseline = parsed.data.min_seq ?? parsed.data.min_next_seq ?? 1;
    return cmrRepository.allocateNextSequence(companyId, baseline);
  }
}

export const cmrService = new CmrService();
