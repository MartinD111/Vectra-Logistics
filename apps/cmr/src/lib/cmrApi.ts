import { createCmrSessionGuard, type CmrArchiveSession } from './cmrTenantArchive';

export type CmrStorageSource = 'server' | 'local';

export class CmrApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'CmrApiError';
    Object.setPrototypeOf(this, CmrApiError.prototype);
  }
}

export interface ServerCmrDocument {
  id: string;
  company_id?: string | null;
  cmr_number: string;
  file_name: string | null;
  operator_name: string | null;
  cargo_type: string | null;
  consignee_summary: string | null;
  goods_count: number | null;
  metadata: Record<string, unknown> | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  created_at: string;
  updated_at?: string | null;
}

export interface ListCmrDocumentsFilters {
  search?: string;
  cargoType?: string;
  operatorName?: string;
  limit?: number;
  offset?: number;
}

export interface UploadCmrDocumentPayload {
  blob: Blob;
  fileName: string;
  cmrNumber: string;
  operatorName?: string | null;
  cargoType?: string | null;
  consigneeSummary?: string | null;
  goodsCount?: number | null;
  metadata?: Record<string, unknown> | null;
}

export interface AllocateCmrNumberResponse {
  nextSeq: number;
  cmrNumber?: string;
  raw: Record<string, unknown>;
}

export interface LocalCmrHistoryInput {
  id: string;
  serverId?: string | null;
  cmrNumber?: string | null;
  date?: string;
  user?: string;
  count?: number;
  dest?: string;
  cargoType?: string;
  fileName?: string | null;
  storageSource?: CmrStorageSource;
  metadata?: Record<string, unknown> | null;
}

export interface CmrHistoryEntry {
  id: string;
  serverId: string | null;
  cmrNumber: string;
  date: string;
  user: string;
  count: number;
  dest: string;
  cargoType: string;
  fileName: string | null;
  storageSource: CmrStorageSource;
  metadata?: Record<string, unknown> | null;
}

export interface CmrApiRequestOptions {
  signal?: AbortSignal;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function getCmrApiBaseUrl(override?: string): string {
  const configured =
    override ||
    (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
    'http://localhost:8080';
  return configured.replace(/\/+$/, '');
}

function resolveFetch(options?: CmrApiRequestOptions): typeof fetch {
  const fn = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fn) {
    throw new CmrApiError(500, 'Fetch API is not available in this environment.');
  }
  return fn;
}

function requireToken(token: string): string {
  const trimmed = token?.trim();
  if (!trimmed) {
    throw new CmrApiError(401, 'Authentication token is required.');
  }
  return trimmed;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toRecordOrNull(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function toCmrApiError(res: Response): Promise<CmrApiError> {
  let message = `Request failed with status ${res.status}`;
  let code: string | undefined;
  let details: unknown;
  try {
    const payload = (await res.json()) as {
      error?: unknown;
      message?: unknown;
      code?: unknown;
      details?: unknown;
    };
    if (typeof payload.error === 'string' && payload.error.trim()) {
      message = payload.error;
    } else if (typeof payload.message === 'string' && payload.message.trim()) {
      message = payload.message;
    }
    if (typeof payload.code === 'string') code = payload.code;
    details = payload.details;
  } catch {
    // Response body is not JSON; keep generic status message.
  }
  return new CmrApiError(res.status, message, code, details);
}

export function normalizeServerCmrDocument(raw: unknown): ServerCmrDocument {
  const obj = toRecordOrNull(raw) ?? {};
  const id =
    nonEmptyString(obj.id) ??
    nonEmptyString(obj.cmr_number) ??
    nonEmptyString(obj.cmrNumber) ??
    '';
  const cmrNumber =
    nonEmptyString(obj.cmr_number) ??
    nonEmptyString(obj.cmrNumber) ??
    id;

  return {
    id,
    company_id: nonEmptyString(obj.company_id) ?? nonEmptyString(obj.companyId),
    cmr_number: cmrNumber,
    file_name: nonEmptyString(obj.file_name) ?? nonEmptyString(obj.fileName),
    operator_name:
      nonEmptyString(obj.operator_name) ??
      nonEmptyString(obj.operatorName) ??
      nonEmptyString(obj.user),
    cargo_type: nonEmptyString(obj.cargo_type) ?? nonEmptyString(obj.cargoType),
    consignee_summary:
      nonEmptyString(obj.consignee_summary) ??
      nonEmptyString(obj.consigneeSummary) ??
      nonEmptyString(obj.dest),
    goods_count: toFiniteNumber(obj.goods_count ?? obj.goodsCount ?? obj.count),
    metadata: toRecordOrNull(obj.metadata),
    mime_type: nonEmptyString(obj.mime_type) ?? nonEmptyString(obj.mimeType),
    size_bytes: toFiniteNumber(obj.size_bytes ?? obj.sizeBytes),
    created_at:
      nonEmptyString(obj.created_at) ??
      nonEmptyString(obj.createdAt) ??
      nonEmptyString(obj.date) ??
      new Date().toISOString(),
    updated_at: nonEmptyString(obj.updated_at) ?? nonEmptyString(obj.updatedAt),
  };
}

export async function listCmrDocuments(
  token: string,
  filters?: ListCmrDocumentsFilters,
  options?: CmrApiRequestOptions,
): Promise<ServerCmrDocument[]> {
  const authToken = requireToken(token);
  const fetchFn = resolveFetch(options);
  const baseUrl = getCmrApiBaseUrl(options?.baseUrl);

  const params = new URLSearchParams();
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.cargoType?.trim()) params.set('cargo_type', filters.cargoType.trim());
  if (filters?.operatorName?.trim()) params.set('operator_name', filters.operatorName.trim());
  if (filters?.limit !== undefined && Number.isFinite(filters.limit)) {
    params.set('limit', String(filters.limit));
  }
  if (filters?.offset !== undefined && Number.isFinite(filters.offset)) {
    params.set('offset', String(filters.offset));
  }

  const query = params.toString();
  const url = `${baseUrl}/api/v1/cmr/documents${query ? `?${query}` : ''}`;
  const res = await fetchFn(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
    signal: options?.signal,
  });

  if (!res.ok) {
    throw await toCmrApiError(res);
  }

  const payload = (await res.json()) as unknown;
  const record = toRecordOrNull(payload);
  const items = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.documents)
      ? record.documents
      : Array.isArray(record?.items)
        ? record.items
        : Array.isArray(record?.data)
          ? record.data
          : [];

  return items.map(normalizeServerCmrDocument);
}

export async function uploadCmrDocument(
  token: string,
  payload: UploadCmrDocumentPayload,
  options?: CmrApiRequestOptions,
): Promise<ServerCmrDocument> {
  const authToken = requireToken(token);
  const fetchFn = resolveFetch(options);
  const baseUrl = getCmrApiBaseUrl(options?.baseUrl);

  const formData = new FormData();
  formData.append('file', payload.blob, payload.fileName || `CMR_${payload.cmrNumber}.pdf`);
  formData.append('cmr_number', payload.cmrNumber);
  if (payload.operatorName?.trim()) formData.append('operator_name', payload.operatorName.trim());
  if (payload.cargoType?.trim()) formData.append('cargo_type', payload.cargoType.trim());
  if (payload.consigneeSummary?.trim()) {
    formData.append('consignee_summary', payload.consigneeSummary.trim());
  }
  if (payload.goodsCount !== undefined && payload.goodsCount !== null && Number.isFinite(payload.goodsCount)) {
    formData.append('goods_count', String(payload.goodsCount));
  }
  if (payload.metadata !== undefined && payload.metadata !== null) {
    formData.append('metadata', JSON.stringify(payload.metadata));
  }

  const res = await fetchFn(`${baseUrl}/api/v1/cmr/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
    body: formData,
    signal: options?.signal,
  });

  if (!res.ok) {
    throw await toCmrApiError(res);
  }

  const data = (await res.json()) as unknown;
  const record = toRecordOrNull(data);
  const docPayload = record?.document ?? record?.data ?? data;
  return normalizeServerCmrDocument(docPayload);
}

export async function downloadCmrDocumentBlob(
  token: string,
  documentId: string,
  options?: CmrApiRequestOptions,
): Promise<Blob> {
  const authToken = requireToken(token);
  const id = nonEmptyString(documentId);
  if (!id) {
    throw new CmrApiError(400, 'Document ID is required.');
  }
  const fetchFn = resolveFetch(options);
  const baseUrl = getCmrApiBaseUrl(options?.baseUrl);

  const res = await fetchFn(
    `${baseUrl}/api/v1/cmr/documents/${encodeURIComponent(id)}/download`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
      signal: options?.signal,
    },
  );

  if (!res.ok) {
    throw await toCmrApiError(res);
  }

  return res.blob();
}

export async function deleteCmrDocument(
  token: string,
  documentId: string,
  options?: CmrApiRequestOptions,
): Promise<void> {
  const authToken = requireToken(token);
  const id = nonEmptyString(documentId);
  if (!id) {
    throw new CmrApiError(400, 'Document ID is required.');
  }
  const fetchFn = resolveFetch(options);
  const baseUrl = getCmrApiBaseUrl(options?.baseUrl);

  const res = await fetchFn(`${baseUrl}/api/v1/cmr/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
    signal: options?.signal,
  });

  if (!res.ok) {
    throw await toCmrApiError(res);
  }
}

export async function allocateNextCmrNumber(
  token: string,
  minNextSeq?: number,
  options?: CmrApiRequestOptions,
): Promise<AllocateCmrNumberResponse> {
  const authToken = requireToken(token);
  const fetchFn = resolveFetch(options);
  const baseUrl = getCmrApiBaseUrl(options?.baseUrl);

  const body =
    minNextSeq !== undefined && Number.isFinite(minNextSeq)
      ? { min_next_seq: minNextSeq }
      : {};

  const res = await fetchFn(`${baseUrl}/api/v1/cmr/numbers/next`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: options?.signal,
  });

  if (!res.ok) {
    throw await toCmrApiError(res);
  }

  const payload = (await res.json()) as unknown;
  const raw = toRecordOrNull(payload) ?? {};
  const nextSeq = toFiniteNumber(
    raw.next_seq ??
      raw.nextSeq ??
      raw.sequence ??
      raw.next_number ??
      raw.nextNumber ??
      raw.number ??
      raw.seq,
  );
  if (nextSeq === null) {
    throw new CmrApiError(502, 'Invalid CMR sequence allocation response.');
  }

  const cmrNumber = nonEmptyString(raw.cmr_number) ?? nonEmptyString(raw.cmrNumber) ?? undefined;
  return { nextSeq, cmrNumber, raw };
}

function normalizeLookupKey(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.toLowerCase() : null;
}

export function normalizeLocalCmrHistoryEntry(entry: LocalCmrHistoryInput): CmrHistoryEntry {
  const id = nonEmptyString(entry.id) ?? nonEmptyString(entry.cmrNumber) ?? '';
  const cmrNumber = nonEmptyString(entry.cmrNumber) ?? id;
  const serverId = nonEmptyString(entry.serverId);
  const storageSource: CmrStorageSource =
    entry.storageSource === 'server' || (entry.storageSource !== 'local' && Boolean(serverId))
      ? 'server'
      : 'local';

  return {
    id,
    serverId,
    cmrNumber,
    date: nonEmptyString(entry.date) ?? new Date(0).toISOString(),
    user: nonEmptyString(entry.user) ?? 'Operater',
    count: toFiniteNumber(entry.count) ?? 0,
    dest: nonEmptyString(entry.dest) ?? '',
    cargoType: nonEmptyString(entry.cargoType) ?? 'general',
    fileName: nonEmptyString(entry.fileName) ?? (cmrNumber ? `CMR_${cmrNumber}.pdf` : null),
    storageSource,
    metadata: entry.metadata ?? null,
  };
}

export function serverCmrDocumentToHistoryEntry(
  doc: ServerCmrDocument,
  localMatch?: LocalCmrHistoryInput,
): CmrHistoryEntry {
  const cmrNumber =
    nonEmptyString(doc.cmr_number) ??
    nonEmptyString(localMatch?.cmrNumber) ??
    nonEmptyString(localMatch?.id) ??
    doc.id;
  const id = nonEmptyString(localMatch?.id) ?? cmrNumber;

  return {
    id,
    serverId: doc.id,
    cmrNumber,
    date: nonEmptyString(localMatch?.date) ?? doc.created_at,
    user: doc.operator_name ?? nonEmptyString(localMatch?.user) ?? 'Operater',
    count: doc.goods_count ?? toFiniteNumber(localMatch?.count) ?? 0,
    dest: doc.consignee_summary ?? nonEmptyString(localMatch?.dest) ?? '—',
    cargoType: doc.cargo_type ?? nonEmptyString(localMatch?.cargoType) ?? 'general',
    fileName: doc.file_name ?? nonEmptyString(localMatch?.fileName) ?? `CMR_${cmrNumber}.pdf`,
    storageSource: 'server',
    metadata: doc.metadata ?? localMatch?.metadata ?? null,
  };
}

function localMatchesServerDoc(local: LocalCmrHistoryInput, doc: ServerCmrDocument): boolean {
  const docIdKey = normalizeLookupKey(doc.id);
  const docCmrKey = normalizeLookupKey(doc.cmr_number);
  const localIdKey = normalizeLookupKey(local.id);
  const localServerIdKey = normalizeLookupKey(local.serverId);
  const localCmrKey = normalizeLookupKey(local.cmrNumber);

  if (docIdKey && (localServerIdKey === docIdKey || localIdKey === docIdKey)) {
    return true;
  }
  if (docCmrKey && (localCmrKey === docCmrKey || localIdKey === docCmrKey)) {
    return true;
  }
  return false;
}

/**
 * Merges authoritative server CMR documents with tenant-scoped local IndexedDB
 * history. Deduplicates by `id` / `serverId` / `cmr_number` and marks each
 * resulting entry with `storageSource: 'server' | 'local'`.
 */
export function mergeCmrHistory(
  serverDocs: readonly ServerCmrDocument[],
  localEntries: readonly LocalCmrHistoryInput[],
): CmrHistoryEntry[] {
  const merged: CmrHistoryEntry[] = [];
  const consumedLocalIndices = new Set<number>();
  const seenServerIds = new Set<string>();
  const seenServerCmrNumbers = new Set<string>();

  for (const rawDoc of serverDocs) {
    const doc = normalizeServerCmrDocument(rawDoc);
    const docIdKey = normalizeLookupKey(doc.id);
    const docCmrKey = normalizeLookupKey(doc.cmr_number);

    if (docIdKey && seenServerIds.has(docIdKey)) continue;
    if (docCmrKey && seenServerCmrNumbers.has(docCmrKey)) continue;
    if (docIdKey) seenServerIds.add(docIdKey);
    if (docCmrKey) seenServerCmrNumbers.add(docCmrKey);

    let firstMatch: LocalCmrHistoryInput | undefined;
    localEntries.forEach((local, index) => {
      if (localMatchesServerDoc(local, doc)) {
        consumedLocalIndices.add(index);
        if (!firstMatch) firstMatch = local;
      }
    });

    merged.push(serverCmrDocumentToHistoryEntry(doc, firstMatch));
  }

  const seenLocalIds = new Set<string>();
  localEntries.forEach((local, index) => {
    if (consumedLocalIndices.has(index)) return;
    const normalized = normalizeLocalCmrHistoryEntry(local);
    const localKey = normalizeLookupKey(normalized.id);
    if (!localKey || seenLocalIds.has(localKey)) return;
    seenLocalIds.add(localKey);

    // If a local entry previously carried a serverId that is no longer returned by
    // the server, keep the local history entry intact as local-only rather than
    // silently deleting local data or showing a stale server badge.
    merged.push({
      ...normalized,
      serverId: null,
      storageSource: 'local',
    });
  });

  return merged.sort((a, b) => {
    const aTime = Date.parse(a.date);
    const bTime = Date.parse(b.date);
    const validA = Number.isFinite(aTime) ? aTime : 0;
    const validB = Number.isFinite(bTime) ? bTime : 0;
    return validB - validA;
  });
}

export async function fetchAndMergeCmrHistory(params: {
  session: CmrArchiveSession;
  getCurrentSession: () => CmrArchiveSession;
  localHistory: readonly LocalCmrHistoryInput[];
  filters?: ListCmrDocumentsFilters;
  options?: CmrApiRequestOptions;
}): Promise<{ documents: ServerCmrDocument[]; history: CmrHistoryEntry[] }> {
  const { session, getCurrentSession, localHistory, filters, options } = params;
  if (!session.userId?.trim() || !session.companyId?.trim() || !session.token?.trim()) {
    throw new CmrApiError(401, 'CMR tenant session is required for server sync.');
  }

  const guard = createCmrSessionGuard(session, getCurrentSession);
  const documents = await guard.run(() =>
    listCmrDocuments(session.token!, filters, options),
  );
  const history = mergeCmrHistory(documents, localHistory);
  return { documents, history };
}
