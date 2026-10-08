export interface CmrArchiveSession {
  userId: string | null;
  companyId: string | null;
  token: string | null;
}

export interface CmrArchiveStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T): Promise<void>;
}

export interface CmrObjectUrlAdapter {
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
}

const STATE_KEY_PREFIX = 'vectra_cmr_tenant_v1_state';
const PDF_KEY_PREFIX = 'vectra_cmr_tenant_v1_pdf';

function requireKeyPart(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} is required for a tenant archive key.`);
  return encodeURIComponent(trimmed);
}

/** Tenant identity is deliberately the platform company ID, never a local CMR operator ID. */
export function cmrTenantStateKey(companyId: string): string {
  return `${STATE_KEY_PREFIX}:${requireKeyPart(companyId, 'Company ID')}`;
}

export function cmrTenantPdfKey(companyId: string, documentId: string): string {
  return `${PDF_KEY_PREFIX}:${requireKeyPart(companyId, 'Company ID')}:${requireKeyPart(documentId, 'Document ID')}`;
}

function hasTenantSession(session: CmrArchiveSession): boolean {
  return Boolean(session.userId?.trim() && session.companyId?.trim() && session.token?.trim());
}

function sessionsMatch(left: CmrArchiveSession, right: CmrArchiveSession): boolean {
  return left.userId === right.userId && left.companyId === right.companyId && left.token === right.token;
}

export function createCmrSessionGuard(
  captured: CmrArchiveSession,
  current: () => CmrArchiveSession,
) {
  const isCurrent = () => sessionsMatch(captured, current());
  const assertCurrent = () => {
    if (!isCurrent()) throw new Error('CMR session changed before the operation completed.');
  };

  return {
    isCurrent,
    assertCurrent,
    async run<T>(operation: () => Promise<T>): Promise<T> {
      assertCurrent();
      const result = await operation();
      assertCurrent();
      return result;
    },
  };
}

/**
 * An archive handle is bound to one authenticated browser session. Old unowned
 * keys are intentionally not inspected or migrated here.
 */
export function createCmrTenantArchive(
  session: CmrArchiveSession,
  currentSession: () => CmrArchiveSession,
  storage: CmrArchiveStorage,
) {
  const available = hasTenantSession(session);
  const companyId = available ? session.companyId : null;
  const guard = createCmrSessionGuard(session, currentSession);

  return {
    available,
    async getState<T = unknown>(): Promise<T | null> {
      if (!available || !companyId) return null;
      return (await guard.run(() => storage.get<T>(cmrTenantStateKey(companyId)))) ?? null;
    },
    async setState<T = unknown>(value: T): Promise<boolean> {
      if (!available || !companyId) return false;
      await guard.run(() => storage.set(cmrTenantStateKey(companyId), value));
      return true;
    },
    async getPdf(documentId: string): Promise<Blob | null> {
      if (!available || !companyId) return null;
      return (await guard.run(() => storage.get<Blob>(cmrTenantPdfKey(companyId, documentId)))) ?? null;
    },
    async setPdf(documentId: string, blob: Blob): Promise<boolean> {
      if (!available || !companyId) return false;
      await guard.run(() => storage.set(cmrTenantPdfKey(companyId, documentId), blob));
      return true;
    },
    guard,
  };
}

export function createCmrObjectUrlRegistry(adapter: CmrObjectUrlAdapter) {
  const activeUrls = new Set<string>();

  return {
    create(blob: Blob): string {
      const url = adapter.createObjectURL(blob);
      activeUrls.add(url);
      return url;
    },
    revoke(url: string): void {
      if (!activeUrls.delete(url)) return;
      adapter.revokeObjectURL(url);
    },
    revokeAll(): void {
      for (const url of activeUrls) adapter.revokeObjectURL(url);
      activeUrls.clear();
    },
    get size(): number {
      return activeUrls.size;
    },
  };
}
