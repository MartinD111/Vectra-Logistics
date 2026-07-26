export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    // WR-04: optional machine-readable signal for callers that need to
    // branch on *why* a request failed without depending on the human-
    // readable message string staying stable (e.g. plugins.service.ts's
    // upgrade() 'action_set_changed' — see InstalledPluginsCard.tsx).
    // Both fields are optional/backward-compatible — every existing
    // `new AppError(status, message)` call site across the codebase is
    // unaffected.
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
