export interface ProgramIntentScope {
  userId: string;
  companyId: string;
  workspaceSlug: string;
  programId: string;
}

export interface ProgramIntentHandoff {
  prompt: string;
  createdAt: number;
}

export type ProgramIntentStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const PROGRAM_INTENT_TTL_MS = 30 * 60 * 1000;
const STORAGE_PREFIX = 'vectra:program-intent:v1';

function storageKey(scope: ProgramIntentScope): string | null {
  if (!scope.userId || !scope.companyId || !scope.workspaceSlug || !scope.programId) return null;
  return `${STORAGE_PREFIX}:${[
    scope.userId,
    scope.companyId,
    scope.workspaceSlug,
    scope.programId,
  ].map(encodeURIComponent).join(':')}`;
}

function scopeMatches(value: unknown, scope: ProgramIntentScope): boolean {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ProgramIntentScope>;
  return candidate.userId === scope.userId
    && candidate.companyId === scope.companyId
    && candidate.workspaceSlug === scope.workspaceSlug
    && candidate.programId === scope.programId;
}

function sessionStorageOrNull(): ProgramIntentStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function writeProgramIntentHandoff(
  scope: ProgramIntentScope,
  prompt: string,
  storage: ProgramIntentStorage | null = sessionStorageOrNull(),
  now = Date.now(),
): boolean {
  const key = storageKey(scope);
  if (!key || !storage || !prompt.trim()) return false;
  try {
    storage.setItem(key, JSON.stringify({ version: 1, scope, prompt, createdAt: now }));
    return true;
  } catch {
    return false;
  }
}

export function readProgramIntentHandoff(
  scope: ProgramIntentScope,
  storage: ProgramIntentStorage | null = sessionStorageOrNull(),
  now = Date.now(),
): ProgramIntentHandoff | null {
  const key = storageKey(scope);
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') {
      storage.removeItem(key);
      return null;
    }
    const record = value as { version?: unknown; scope?: unknown; prompt?: unknown; createdAt?: unknown };
    const createdAt = typeof record.createdAt === 'number' ? record.createdAt : NaN;
    const validScope = scopeMatches(record.scope, scope);
    if (record.version !== 1 || !validScope || typeof record.prompt !== 'string'
      || !record.prompt.trim() || !Number.isFinite(createdAt)
      || createdAt > now + 60_000 || now - createdAt > PROGRAM_INTENT_TTL_MS) {
      storage.removeItem(key);
      return null;
    }
    return { prompt: record.prompt, createdAt };
  } catch {
    try { storage.removeItem(key); } catch { /* Storage can be disabled for the whole session. */ }
    return null;
  }
}

export function clearProgramIntentHandoff(
  scope: ProgramIntentScope,
  storage: ProgramIntentStorage | null = sessionStorageOrNull(),
): boolean {
  const key = storageKey(scope);
  if (!key || !storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
