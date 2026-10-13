type Timer = (work: () => void, delay: number) => () => void;
const timer: Timer = (work, delay) => {
  const handle = setTimeout(work, delay);
  return () => clearTimeout(handle);
};

/** One trailing preview task; obsolete worker responses never become current. */
export class EvaluationScheduler<T> {
  private version = 0;
  private controller: AbortController | null = null;
  private cancelTimer: (() => void) | null = null;

  constructor(private readonly scheduleTimer: Timer = timer) {}

  cancel() {
    this.version++;
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.controller?.abort();
    this.controller = null;
  }

  schedule(
    work: (signal: AbortSignal) => Promise<T>,
    success: (result: T) => void,
    failure: (error: unknown) => void,
    delay = 0,
  ) {
    this.cancel();
    const version = this.version;
    const controller = new AbortController();
    this.controller = controller;
    const current = () => version === this.version && !controller.signal.aborted;
    const start = () => {
      this.cancelTimer = null;
      void Promise.resolve().then(() => current() ? work(controller.signal) : undefined)
        .then((result) => { if (current()) success(result as T); })
        .catch((error: unknown) => { if (current()) failure(error); });
    };
    if (delay > 0) this.cancelTimer = this.scheduleTimer(start, delay);
    else start();
  }
}
