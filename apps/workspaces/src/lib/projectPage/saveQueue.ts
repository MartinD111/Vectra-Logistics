export interface SaveState {
  revision: number;
  savedRevision: number;
  status: 'idle' | 'pending' | 'saving' | 'saved' | 'error';
}

const saveGroups = new Map<string, Promise<void>>();

export function waitForSaveGroup(id: string): Promise<void> {
  return (saveGroups.get(id) ?? Promise.resolve()).catch(() => {});
}

/** Serialize entire drains, not individual requests: an old session's final
 * coalesced patch must finish before a newly mounted session starts writing. */
export function serializeSaveGroup(id: string, work: () => Promise<void>): Promise<void> {
  const prior = saveGroups.get(id) ?? Promise.resolve();
  const current = prior.catch(() => {}).then(work);
  saveGroups.set(id, current);
  void current.finally(() => {
    if (saveGroups.get(id) === current) saveGroups.delete(id);
  }).catch(() => {});
  return current;
}

/** One queue per mounted page: snapshots never overlap, newer edits coalesce. */
export class SaveQueue<T extends object> {
  private pending: T | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failureMessage: string | null = null;
  private state: SaveState = { revision: 0, savedRevision: 0, status: 'idle' };
  get errorMessage() { return this.failureMessage; }

  constructor(
    private readonly save: (patch: T) => Promise<unknown>,
    private readonly merge: (older: T, newer: T) => T,
    private readonly notify: (state: SaveState) => void = () => {},
    private readonly serialize: (work: () => Promise<void>) => Promise<void> = (work) => work(),
  ) {}

  private publish(status: SaveState['status']) {
    this.state = { ...this.state, status };
    this.notify({ ...this.state });
  }

  enqueue(patch: T, delay = 1500) {
    this.pending = this.pending ? this.merge(this.pending, patch) : patch;
    this.state.revision += 1;
    this.publish(this.running ? 'saving' : 'pending');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, delay);
  }

  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.running) return this.running;
    if (!this.pending) return Promise.resolve();
    this.running = this.serialize(() => this.drain()).finally(() => { this.running = null; });
    return this.running;
  }

  private async drain() {
    while (this.pending) {
      const patch = this.pending;
      const revision = this.state.revision;
      this.pending = null;
      this.failureMessage = null;
      this.publish('saving');
      try {
        await this.save(patch);
        this.state.savedRevision = revision;
        this.publish(this.pending ? 'pending' : 'saved');
      } catch (error) {
        this.failureMessage = error instanceof Error ? error.message : 'Saving failed. Please try again.';
        // New values win, but fields present only in the failed request survive.
        this.pending = this.pending ? this.merge(patch, this.pending) : patch;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.publish('error');
        return;
      }
    }
  }
}
