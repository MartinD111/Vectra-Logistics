type StoragePort = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function session(): StoragePort | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage; }
  catch { return null; }
}

/**
 * Persist only the request UUID until the server confirms a terminal state.
 * The run's inputs and results always come from the authenticated API.
 */
export class ProgramRunRequests {
  private readonly memory = new Map<string, string>();
  private readonly prefix: string;

  constructor(
    scope: { company: string; user: string; workspace: string; workflow: string; program: string },
    private readonly storage: StoragePort | null = session(),
  ) {
    const parts = [scope.company, scope.user, scope.workspace, scope.workflow, scope.program];
    this.prefix = parts.every(Boolean) ? 'vectra:run:v1:' + parts.map(encodeURIComponent).join(':') + ':' : '';
  }

  read(source: string): string | null {
    const cached = this.memory.get(source);
    if (cached) return cached;
    if (!this.prefix || !source) return null;
    try {
      const key = this.storage?.getItem(this.prefix + encodeURIComponent(source));
      return key && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key) ? key : null;
    } catch { return null; }
  }

  begin(source: string): string {
    const key = this.read(source) ?? crypto.randomUUID();
    this.memory.set(source, key);
    if (this.prefix) {
      try { this.storage?.setItem(this.prefix + encodeURIComponent(source), key); }
      catch { /* Memory still protects retries while this panel is open. */ }
    }
    return key;
  }

  finish(source: string, key: string) {
    if (this.read(source) !== key) return;
    this.memory.delete(source);
    if (this.prefix) {
      try { this.storage?.removeItem(this.prefix + encodeURIComponent(source)); }
      catch { /* A later replay can only retrieve the original result. */ }
    }
  }
}
