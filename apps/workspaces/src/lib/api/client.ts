import { apiFetch as sharedApiFetch, ApiError as SharedApiError } from '@vectra/api-client';

export const ApiError = SharedApiError;

export const client = {
  apiFetch<T>(path: string, method?: string, body?: unknown, options?: { signal?: AbortSignal }): Promise<T> {
    return sharedApiFetch<T>(path, method as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | undefined, body, options);
  }
};

export function apiFetch<T>(path: string, method?: string, body?: unknown, options?: { signal?: AbortSignal }): Promise<T> {
  return client.apiFetch<T>(path, method, body, options);
}
