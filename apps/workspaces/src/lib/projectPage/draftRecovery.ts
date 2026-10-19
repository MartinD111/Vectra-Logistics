export interface RecoverySnapshot<T> { version: 1; id: string; patch: T }
interface StoragePort { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
const memory = new Map<string, string>();
export function pageRecoveryKey(identity: string, projectId: string, pageId: string) {
  return `vectra:page-draft:v1:${JSON.stringify([identity, projectId, pageId])}`;
}
/** Same-tab recovery only. No provider data or credentials; never a server save. */
export class PageDraftRecovery<T extends object> {
  durable = true;
  constructor(private readonly key: string, private readonly storage: () => StoragePort = () => sessionStorage) {}
  read(): RecoverySnapshot<T> | null {
    let raw = memory.get(this.key) ?? null;
    try { const stored = this.storage().getItem(this.key); raw ??= stored; } catch { this.durable = false; }
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as RecoverySnapshot<T>;
      return value.version === 1 && typeof value.id === 'string' && value.patch && typeof value.patch === 'object' && !Array.isArray(value.patch) ? value : null;
    } catch { return null; }
  }
  write(patch: T): RecoverySnapshot<T> {
    const snapshot: RecoverySnapshot<T> = { version: 1, id: `${Date.now()}:${Math.random()}`, patch };
    const raw = JSON.stringify(snapshot);
    memory.set(this.key, raw);
    try { this.storage().setItem(this.key, raw); } catch { this.durable = false; }
    return snapshot;
  }
  acknowledge(id: string) {
    if (this.read()?.id !== id) return; // An old queue cannot erase a newer session's work.
    memory.delete(this.key);
    try { this.storage().removeItem(this.key); } catch { this.durable = false; }
  }
}
