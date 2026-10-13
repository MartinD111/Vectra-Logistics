import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { createSessionGuard, sessionIdentity } from '../../../../../packages/auth/src/sessionCache';

test('completion hook isolates identity, aborts lifecycle requests and exposes capability states', async () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const originalLoad = loader._load;
  const hooks = React as unknown as Record<string, unknown>;
  const saved = { useCallback: hooks.useCallback, useRef: hooks.useRef, useEffect: hooks.useEffect };
  const refs: { current: unknown }[] = [];
  const effects: { deps: unknown[]; cleanup?: () => void }[] = [];
  let index = 0;
  hooks.useCallback = (callback: unknown) => callback;
  hooks.useRef = (initial: unknown) => { const slot = index++; return refs[slot] ?? (refs[slot] = { current: initial }); };
  hooks.useEffect = (effect: () => (() => void) | void, deps: unknown[]) => {
    const slot = index++, prior = effects[slot];
    if (!prior || deps.some((value, i) => value !== prior.deps[i])) {
      prior?.cleanup?.();
      effects[slot] = { deps, cleanup: effect() || undefined };
    }
  };
  let user = { id: 'a', company_id: 'company-a' }, token = 'token-a';
  let config: { provider: string; hasApiKey: boolean; localEndpoint: string | null } = { provider: 'openai', hasApiKey: true, localEndpoint: null };
  const requests: { signal: AbortSignal; resolve: (reply: unknown) => void }[] = [];
  const transport = (_req: unknown, options: { signal: AbortSignal }) => new Promise(resolve => requests.push({ signal: options.signal, resolve }));
  const refetch = () => Promise.resolve();
  loader._load = (name, parent, main) => {
    if (name === '@tanstack/react-query') return { useQuery: () => ({ data: config, isLoading: false, error: null, refetch }) };
    if (name === '@vectra/auth') return { createSessionGuard, sessionIdentity, getToken: () => token, getStoredUser: () => user };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user, token }) };
    if (name === './useSessionMutation') return {};
    if (name === '@/lib/ai/requestLifetime') return require('./requestLifetime');
    if (name === '@/lib/api/ai.api') return { aiApi: { getConfig() {}, complete: transport }, completeLocal: (_endpoint: string, _model: string, req: unknown, options: { signal: AbortSignal }) => transport(req, options) };
    return originalLoad(name, parent, main);
  };
  try {
    const { useAiComplete } = require('../hooks/useAi');
    // This test supplies React's dispatcher explicitly; no mounted tree is used.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const render = () => { index = 0; return useAiComplete(); };
    let completion = render();
    assert.equal(completion.isLoading, false);
    assert.equal(completion.error, null);
    assert.equal(completion.refetch, refetch);
    const oldClosure = completion.complete;
    const pending = completion.complete({ prompt: 'draft' });
    token = 'token-b';
    completion = render();
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(requests[0].signal.aborted, true);
    requests[0].resolve({ text: 'late' });
    const count = requests.length;
    await assert.rejects(oldClosure({ prompt: 'queued' }), /Session changed/);
    assert.equal(requests.length, count);

    const changedWhileWaiting = completion.complete({ prompt: 'draft' });
    user = { id: 'b', company_id: 'company-b' };
    requests[1].resolve({ text: 'wrong tenant' });
    await assert.rejects(changedWhileWaiting, /Session changed/);
    config = { provider: 'local', hasApiKey: false, localEndpoint: 'http://localhost:11434' };
    completion = render();
    const local = completion.complete({ prompt: 'local' });
    effects.forEach(effect => effect?.cleanup?.());
    await assert.rejects(local, { name: 'AbortError' });
    assert.equal(requests[2].signal.aborted, true);
  } finally {
    effects.forEach(effect => effect?.cleanup?.());
    Object.assign(hooks, saved);
    loader._load = originalLoad;
  }
});
