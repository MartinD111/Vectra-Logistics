import { z } from 'zod';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CMR_PDF_BYTES = 15 * 1024 * 1024;
export const CMR_WRITE_ROLES = [
  'admin',
  'dispatcher',
  'logist',
  'finance',
  'carrier',
  'shipper',
] as const;

export interface CmrDocumentRow {
  id: string;
  company_id: string;
  created_by: string | null;
  cmr_number: string;
  operator_name: string | null;
  cargo_type: string | null;
  consignee_summary: string | null;
  goods_count: number;
  load_id: string | null;
  shipment_id: string | null;
  metadata: Record<string, unknown>;
  file_path: string;
  file_name: string;
  size_bytes: number;
  sha256: string;
  created_at: Date;
}

export interface CmrDocumentPublic {
  id: string;
  company_id: string;
  created_by: string | null;
  cmr_number: string;
  operator_name: string | null;
  cargo_type: string | null;
  consignee_summary: string | null;
  goods_count: number;
  load_id: string | null;
  shipment_id: string | null;
  metadata: Record<string, unknown>;
  file_name: string;
  size_bytes: number;
  sha256: string;
  mime_type: string;
  download_url: string;
  created_at: string;
}

export interface InsertCmrDocumentRecord {
  id: string;
  companyId: string;
  createdBy: string | null;
  cmrNumber: string;
  operatorName: string | null;
  cargoType: string | null;
  consigneeSummary: string | null;
  goodsCount: number;
  loadId: string | null;
  shipmentId: string | null;
  metadata: Record<string, unknown>;
  filePath: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
}

export interface ListCmrDocumentsFilters {
  q?: string;
  cargo_type?: string;
  operator_name?: string;
  load_id?: string;
  shipment_id?: string;
  limit: number;
  offset: number;
}

export interface CmrNumberAllocation {
  allocated_seq: number;
  current_seq: number;
  next_seq: number;
}

function optionalTrimmedString(maxLen: number) {
  return z.preprocess((value) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }, z.string().max(maxLen).nullable());
}

function optionalUuidString(fieldName: string) {
  return z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value !== 'string') return value;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    },
    z
      .string()
      .regex(UUID_PATTERN, `${fieldName} must be a valid UUID`)
      .nullable(),
  );
}

export const ListCmrDocumentsQuerySchema = z.object({
  q: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined),
    z.string().max(160).optional(),
  ),
  search: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined),
    z.string().max(160).optional(),
  ),
  cargo_type: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined),
    z.string().max(64).optional(),
  ),
  operator_name: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined),
    z.string().max(160).optional(),
  ),
  load_id: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined),
    z.string().regex(UUID_PATTERN, 'load_id must be a valid UUID').optional(),
  ),
  shipment_id: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined),
    z.string().regex(UUID_PATTERN, 'shipment_id must be a valid UUID').optional(),
  ),
  limit: z.preprocess(
    (value) => (value === undefined || value === '' ? 200 : Number(value)),
    z.number().int().min(1).max(500),
  ),
  offset: z.preprocess(
    (value) => (value === undefined || value === '' ? 0 : Number(value)),
    z.number().int().min(0).max(100_000),
  ),
});

export const CreateCmrDocumentBodySchema = z.object({
  cmr_number: z
    .string({ error: 'cmr_number is required' })
    .trim()
    .min(1, 'cmr_number is required')
    .max(80, 'cmr_number must be at most 80 characters'),
  operator_name: optionalTrimmedString(160),
  cargo_type: optionalTrimmedString(64),
  consignee_summary: optionalTrimmedString(500),
  goods_count: z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') return 0;
      if (typeof value === 'number') return value;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return 0;
        return Number(trimmed);
      }
      return Number.NaN;
    },
    z.number().int('goods_count must be an integer').min(0).max(100_000),
  ),
  load_id: optionalUuidString('load_id'),
  shipment_id: optionalUuidString('shipment_id'),
  metadata: z.preprocess(
    (value, ctx) => {
      if (value === undefined || value === null || value === '') return {};
      let candidate: unknown = value;
      if (typeof value === 'string') {
        if (value.length > 65_536) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'metadata exceeds 64 KB limit',
          });
          return z.NEVER;
        }
        try {
          candidate = JSON.parse(value);
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'metadata must be valid JSON',
          });
          return z.NEVER;
        }
      }
      if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'metadata must be a JSON object',
        });
        return z.NEVER;
      }
      return candidate;
    },
    z.record(z.string(), z.unknown()),
  ),
});

export type CreateCmrDocumentBody = z.infer<typeof CreateCmrDocumentBodySchema>;

export const NextCmrNumberBodySchema = z.object({
  min_seq: z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : Number(value)),
    z.number().int().min(1).max(999_999_999).optional(),
  ),
  min_next_seq: z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? undefined : Number(value)),
    z.number().int().min(1).max(999_999_999).optional(),
  ),
});
