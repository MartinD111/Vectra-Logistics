import { getToken, clearSession } from '@vectra/auth';

const API_BASE =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) ||
  'http://localhost:8080';
const WORKSPACES_BASE =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_WORKSPACES_URL) ||
  'http://localhost:3001';

// ── Error class ────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    // WR-04: optional machine-readable signal mirrored from the backend's
    // AppError (core/errors/AppError.ts) — lets callers branch on *why* a
    // request failed instead of depending on the human-readable message
    // string staying stable. Both fields are optional/backward-compatible.
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

// ── Core fetch wrapper ─────────────────────────────────────────────────────

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export async function apiFetch<T>(
  path: string,
  method: HttpMethod = 'GET',
  body?: unknown,
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {};

  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let resolvedBody: BodyInit | undefined;

  if (body instanceof FormData) {
    // Let the browser set Content-Type with the correct multipart boundary
    resolvedBody = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    resolvedBody = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: resolvedBody,
    signal: options.signal,
  });

  if (!res.ok) {
    if (res.status === 401) {
      if (typeof window !== 'undefined' && getToken() === token) {
        clearSession();
        // Sign-in lives in Workspaces. Keep Workspaces redirects relative, but
        // send Marketplace and CMR to the shared auth route instead of their
        // nonexistent local /auth paths.
        const workspacesOrigin = new URL(WORKSPACES_BASE).origin;
        const currentOrigin = window.location.origin;
        const isWorkspacesApp = !currentOrigin || currentOrigin === workspacesOrigin;
        if (!(isWorkspacesApp && window.location.pathname.startsWith('/auth'))) {
          window.location.href = isWorkspacesApp
            ? '/auth'
            : `${WORKSPACES_BASE.replace(/\/$/, '')}/auth`;
        }
      }
      // Throw so async callers that await this still get an error boundary
      throw new ApiError(401, 'Session expired — please sign in again');
    }

    let message = `Request failed with status ${res.status}`;
    let code: string | undefined;
    let details: unknown;
    try {
      const payload = (await res.json()) as { error?: string; code?: string; details?: unknown };
      if (payload.error) message = payload.error;
      code = payload.code;
      details = payload.details;
    } catch {
      // Response body was not JSON — keep generic message
    }
    throw new ApiError(res.status, message, code, details);
  }

  // 204 No Content — nothing to deserialise
  if (res.status === 204) return undefined as T;

  return res.json() as Promise<T>;
}
