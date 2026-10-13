'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createSessionGuard, getStoredUser, getToken, sessionIdentity } from '@vectra/auth';
import type { AuthUser } from '@vectra/types';
import { runAiRequest, type AiRequestOptions } from '@/lib/ai/requestLifetime';
import { useSessionMutation } from './useSessionMutation';
import { useAuth } from '@/context/AuthContext';
import {
  aiApi, completeLocal, type AiConfigPublic, type AiCompleteRequest, type AiCompletion,
} from '@/lib/api/ai.api';

const qk = ['ai', 'config'] as const;

/** Sanitized company AI capabilities, available to every authenticated company user. */
export function useAiConfig() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...qk, sessionIdentity(user)],
    queryFn: aiApi.getConfig,
    enabled: !!user?.company_id,
    staleTime: 1000 * 60,
    retry: false,
  });
}

export function useSaveAiConfig() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = [...qk, sessionIdentity(user)];
  return useSessionMutation({
    mutationFn: aiApi.saveConfig,
    onSuccess: (cfg) => {
      qc.setQueryData(key, cfg);
      qc.invalidateQueries({ queryKey: qk });
    },
  });
}

/**
 * Single completion abstraction used by the generator features. Routes cloud
 * providers (openai/gemini) through the backend proxy (key stays server-side)
 * and local providers straight from the browser to the user's endpoint.
 * Callers don't branch on provider.
 */
export function useAiComplete() {
  const capability = useAiConfig();
  const config = capability.data;
  const { user, token } = useAuth();
  const active = useRef(new Set<AbortController>());
  const identity = sessionIdentity(user);
  useEffect(() => {
    const requests = active.current;
    return () => {
      requests.forEach(controller => controller.abort());
      requests.clear();
    };
  }, [identity, token]);

  const complete = useCallback(
    async (req: AiCompleteRequest, options: AiRequestOptions = {}): Promise<AiCompletion> => {
      const cfg: AiConfigPublic | undefined = config;
      if (!cfg) throw new Error('AI is not available in this workspace. Ask an administrator to enable it.');
      if (cfg.provider !== 'local' && !cfg.hasApiKey) {
        throw new Error('AI is not available in this workspace. Ask an administrator to enable it.');
      }
      const guard = createSessionGuard(user, token, () => ({ user: getStoredUser<AuthUser>(), token: getToken() }));
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (options.signal?.aborted) abort();
      else options.signal?.addEventListener('abort', abort, { once: true });
      active.current.add(controller);
      try {
        return await guard.run(() => runAiRequest(signal => {
          if (cfg.provider === 'local') {
            if (!cfg.localEndpoint) throw new Error('Local provider has no endpoint configured.');
            return completeLocal(cfg.localEndpoint, cfg.localModel || 'gemma3', req, { signal });
          }
          return aiApi.complete(req, { signal });
        }, { signal: controller.signal, timeoutMs: options.timeoutMs }));
      } finally {
        active.current.delete(controller);
        options.signal?.removeEventListener('abort', abort);
      }
    },
    [config, user, token],
  );

  return { complete, config, isLoading: capability.isLoading, error: capability.error, refetch: capability.refetch };
}
