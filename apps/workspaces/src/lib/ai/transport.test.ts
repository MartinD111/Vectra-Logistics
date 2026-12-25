import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

test('API client preserves abort signals and sends expired sessions to the shared sign-in page', async () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const originalLoad = loader._load, originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  let token = 'old-token', clears = 0;
  const calls: RequestInit[] = [];
  loader._load = (name, parent, main) => {
    if (name === '@vectra/auth') return { getToken: () => token, clearSession: () => { clears++; } };
    if (name === '@vectra/api-client') return require('../../../../../packages/api-client/src/client');
    return originalLoad(name, parent, main);
  };
  globalThis.window = { location: { pathname: '/programs/id', href: '/programs/id' } } as unknown as Window & typeof globalThis;
  try {
    const { aiApi, completeLocal } = require('../api/ai.api');
    globalThis.fetch = async (_url, options) => {
      calls.push(options!);
      return { ok: true, status: 200, json: async () => ({ text: '{}', choices: [{ message: { content: '{}' } }] }) } as Response;
    };
    const controller = new AbortController();
    const req = { prompt: 'change title', json: true };
    await aiApi.complete(req, { signal: controller.signal });
    await completeLocal('http://localhost:11434/', 'fixture', req, { signal: controller.signal });
    assert.equal(calls.length, 2);
    calls.forEach(call => {
      assert.equal(call.signal, controller.signal);
      assert.equal(JSON.stringify(call.body).includes('signal'), false);
    });
    assert.deepEqual(JSON.parse(calls[0].body as string), req);
    assert.equal(JSON.parse(calls[1].body as string).reasoning_effort, undefined);
    await completeLocal('http://127.0.0.1:11434', 'qwen3:4b', req);
    assert.equal(JSON.parse(calls[2].body as string).reasoning_effort, 'none');
    await completeLocal('http://127.0.0.1:11434', 'qwen3:4b', { prompt: 'Free text' });
    assert.equal(JSON.parse(calls[3].body as string).reasoning_effort, undefined);
    const schema = { type: 'object', required: ['operations'] };
    await completeLocal('http://127.0.0.1:11434', 'qwen3:4b', { ...req, localJsonSchema: schema });
    assert.deepEqual(JSON.parse(calls[4].body as string).response_format.json_schema.schema, schema);
    await aiApi.complete({ ...req, localJsonSchema: schema });
    assert.deepEqual(JSON.parse(calls[5].body as string), req);

    await completeLocal('http://127.0.0.1:11434', 'gemma4:e2b', { ...req, localJsonSchema: schema });
    const gemmaBody = JSON.parse(calls[6].body as string);
    assert.equal(gemmaBody.reasoning_effort, 'none');
    assert.equal(gemmaBody.temperature, 0);
    assert.deepEqual(gemmaBody.response_format.json_schema.schema, schema);
    await completeLocal('http://127.0.0.1:11434', 'gemma4:e2b', req);
    assert.deepEqual(JSON.parse(calls[7].body as string).response_format, { type: 'json_object' });
    await completeLocal('http://127.0.0.1:11434', 'gemma4:e2b', { prompt: 'Free text' });
    const gemmaTextBody = JSON.parse(calls[8].body as string);
    assert.equal(gemmaTextBody.reasoning_effort, undefined);
    assert.equal(gemmaTextBody.temperature, undefined);

    let response: (res: Response) => void = () => {};
    globalThis.fetch = () => new Promise<Response>(resolve => { response = resolve; });
    const old = aiApi.complete(req);
    token = 'new-token';
    response({ ok: false, status: 401 } as Response);
    await assert.rejects(old, { status: 401 });
    assert.equal(clears, 0, 'old 401 must not log a newly signed-in user out');
    assert.equal(window.location.href, '/programs/id');
    const current = aiApi.complete(req);
    response({ ok: false, status: 401 } as Response);
    await assert.rejects(current, { status: 401 });
    assert.equal(clears, 1);
    assert.equal(window.location.href, '/auth');

    globalThis.window = {
      location: { origin: 'http://localhost:3000', pathname: '/board', href: '/board' },
    } as unknown as Window & typeof globalThis;
    const marketplaceRequest = aiApi.complete(req);
    response({ ok: false, status: 401 } as Response);
    await assert.rejects(marketplaceRequest, { status: 401 });
    const workspacesBase = process.env.NEXT_PUBLIC_WORKSPACES_URL || 'http://localhost:3001';
    assert.equal(window.location.href, `${workspacesBase.replace(/\/$/, '')}/auth`);
  } finally {
    loader._load = originalLoad;
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
});
