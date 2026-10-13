export interface AiRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Bounds even transports that ignore abort, while passing an actual signal to fetch. */
export async function runAiRequest<T>(
  request: (signal: AbortSignal) => Promise<T>,
  options: AiRequestOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60_000) {
    throw new Error('AI timeout must be between 1 and 60000 milliseconds.');
  }
  const controller = new AbortController();
  const abort = () => controller.abort(new DOMException('Generation cancelled.', 'AbortError'));
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  let rejectAbort: (reason: unknown) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(controller.signal.reason);
  controller.signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => {
    controller.abort(new DOMException('AI took too long to respond. Try a shorter request.', 'TimeoutError'));
  }, timeoutMs);
  try {
    if (controller.signal.aborted) throw controller.signal.reason;
    return await Promise.race([request(controller.signal), interrupted]);
  } finally {
    clearTimeout(timer);
    controller.signal.removeEventListener('abort', onAbort);
    options.signal?.removeEventListener('abort', abort);
  }
}
