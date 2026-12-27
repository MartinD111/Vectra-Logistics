import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  sendPasswordResetEmail,
  sendTeamInvitationEmail,
  sendTransactionalEmail,
  sendVerificationEmail,
} from './mailer';

const ENV_KEYS = [
  'NODE_ENV',
  'RESEND_API_KEY',
  'POSTMARK_SERVER_TOKEN',
  'SENDGRID_API_KEY',
  'EMAIL_WEBHOOK_URL',
  'EMAIL_WEBHOOK_BEARER',
  'EMAIL_FROM',
  'WORKSPACES_PUBLIC_URL',
] as const;

const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]])) as Record<
  (typeof ENV_KEYS)[number],
  string | undefined
>;

afterEach(() => {
  mock.restoreAll();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe('core/email/mailer', () => {
  it('fails closed cleanly when no provider is configured', async () => {
    let called = false;
    const stubFetch: typeof fetch = async () => {
      called = true;
      return new Response(null, { status: 200 });
    };

    const result = await sendTransactionalEmail(
      { to: 'user@example.test', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' },
      { env: { NODE_ENV: 'production' }, fetch: stubFetch },
    );

    assert.deepEqual(result, { delivered: false, provider: 'none', reason: 'unconfigured' });
    assert.equal(called, false);
  });

  it('fails closed in NODE_ENV=test when no injected test config or opt-in is passed', async () => {
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = 're_live_should_not_fire';

    let called = false;
    mock.method(globalThis, 'fetch', async () => {
      called = true;
      return new Response(null, { status: 200 });
    });

    const result = await sendTransactionalEmail({
      to: 'user@example.test',
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
    });

    assert.deepEqual(result, { delivered: false, provider: 'none', reason: 'unconfigured' });
    assert.equal(called, false);
  });

  it('sends via Resend with expected endpoint, bearer token, payload, and 10s AbortSignal', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const stubFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 });
    };

    const result = await sendTransactionalEmail(
      { to: 'driver@example.test', subject: 'Verify', html: '<p>Verify</p>', text: 'Verify' },
      {
        env: { RESEND_API_KEY: 're_test_123', EMAIL_FROM: 'Dispatch <noreply@vectra.example>' },
        fetch: stubFetch,
      },
    );

    assert.deepEqual(result, { delivered: true, provider: 'resend', status: 200 });
    assert.equal(capturedUrl, 'https://api.resend.com/emails');
    assert.equal(capturedInit?.method, 'POST');
    assert.ok(capturedInit?.signal instanceof AbortSignal);
    assert.deepEqual(capturedInit?.headers, {
      Authorization: 'Bearer re_test_123',
      'Content-Type': 'application/json',
    });
    assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
      from: 'Dispatch <noreply@vectra.example>',
      to: ['driver@example.test'],
      subject: 'Verify',
      html: '<p>Verify</p>',
      text: 'Verify',
    });
  });

  it('sends via Postmark when configured', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const stubFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response('{}', { status: 200 });
    };

    const result = await sendTransactionalEmail(
      { to: 'ops@example.test', subject: 'Reset', html: '<p>Reset</p>', text: 'Reset' },
      { env: { POSTMARK_SERVER_TOKEN: 'pm_tok_abc' }, fetch: stubFetch },
    );

    assert.deepEqual(result, { delivered: true, provider: 'postmark', status: 200 });
    assert.equal(capturedUrl, 'https://api.postmarkapp.com/email');
    assert.deepEqual(capturedInit?.headers, {
      'X-Postmark-Server-Token': 'pm_tok_abc',
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
      From: 'Vectra <noreply@vectra.local>',
      To: 'ops@example.test',
      Subject: 'Reset',
      HtmlBody: '<p>Reset</p>',
      TextBody: 'Reset',
    });
  });

  it('sends via SendGrid with parsed from address and text/html content', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const stubFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(null, { status: 202 });
    };

    const result = await sendTransactionalEmail(
      { to: 'team@example.test', subject: 'Invite', html: '<p>Join</p>', text: 'Join' },
      {
        env: { SENDGRID_API_KEY: 'sg_key_999', EMAIL_FROM: 'Vectra Ops <ops@vectra.example>' },
        fetch: stubFetch,
      },
    );

    assert.deepEqual(result, { delivered: true, provider: 'sendgrid', status: 202 });
    assert.equal(capturedUrl, 'https://api.sendgrid.com/v3/mail/send');
    assert.deepEqual(capturedInit?.headers, {
      Authorization: 'Bearer sg_key_999',
      'Content-Type': 'application/json',
    });
    assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
      personalizations: [{ to: [{ email: 'team@example.test' }] }],
      from: { name: 'Vectra Ops', email: 'ops@vectra.example' },
      subject: 'Invite',
      content: [
        { type: 'text/plain', value: 'Join' },
        { type: 'text/html', value: '<p>Join</p>' },
      ],
    });
  });

  it('sends via generic EMAIL_WEBHOOK_URL with optional EMAIL_WEBHOOK_BEARER', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const stubFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response('{}', { status: 200 });
    };

    const result = await sendTransactionalEmail(
      { to: 'a@example.test', subject: 'Test', html: '<p>Body</p>', text: 'Body' },
      {
        env: {
          EMAIL_WEBHOOK_URL: 'https://mail-relay.internal/send',
          EMAIL_WEBHOOK_BEARER: 'hook-secret-bearer',
        },
        fetch: stubFetch,
      },
    );

    assert.deepEqual(result, { delivered: true, provider: 'webhook', status: 200 });
    assert.equal(capturedUrl, 'https://mail-relay.internal/send');
    assert.deepEqual(capturedInit?.headers, {
      'Content-Type': 'application/json',
      Authorization: 'Bearer hook-secret-bearer',
    });
    assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
      from: 'Vectra <noreply@vectra.local>',
      to: 'a@example.test',
      subject: 'Test',
      html: '<p>Body</p>',
      text: 'Body',
    });
  });

  it('returns delivered: false without throwing or leaking tokens/secrets on HTTP error or timeout', async () => {
    const warnings: unknown[][] = [];
    mock.method(console, 'warn', (...args: unknown[]) => {
      warnings.push(args);
    });

    const httpFailFetch: typeof fetch = async () => new Response('sensitive provider body', { status: 502 });
    const secretToken = 'secret-verify-token-value-12345';

    const httpResult = await sendVerificationEmail('user@example.test', secretToken, {
      env: { RESEND_API_KEY: 're_secret_api_key_999' },
      fetch: httpFailFetch,
    });

    assert.deepEqual(httpResult, {
      delivered: false,
      provider: 'resend',
      status: 502,
      reason: 'http_502',
    });

    const timeoutFetch: typeof fetch = async () => {
      const err = new Error(`request failed for ${secretToken}`);
      err.name = 'TimeoutError';
      throw err;
    };

    const timeoutResult = await sendPasswordResetEmail('user@example.test', secretToken, {
      env: { POSTMARK_SERVER_TOKEN: 'pm_secret_999' },
      fetch: timeoutFetch,
    });

    assert.deepEqual(timeoutResult, {
      delivered: false,
      provider: 'postmark',
      reason: 'timeout',
    });

    const serializedLogs = warnings.flat().map(String).join(' ');
    assert.equal(serializedLogs.includes(secretToken), false);
    assert.equal(serializedLogs.includes('re_secret_api_key_999'), false);
    assert.equal(serializedLogs.includes('pm_secret_999'), false);
    assert.equal(serializedLogs.includes('sensitive provider body'), false);
  });

  it('builds properly encoded verification, password reset, and team invitation URLs', async () => {
    const payloads: Array<{ html: string; text: string; subject: string }> = [];
    const stubFetch: typeof fetch = async (_input, init) => {
      const parsed = JSON.parse(String(init?.body)) as { html: string; text: string; subject: string };
      payloads.push(parsed);
      return new Response('{}', { status: 200 });
    };

    const env = {
      RESEND_API_KEY: 're_key',
      WORKSPACES_PUBLIC_URL: 'https://app.vectra.example/',
    };
    const token = 'tok+special/char=1';
    const encoded = encodeURIComponent(token);

    await sendVerificationEmail('u@example.test', token, { env, fetch: stubFetch });
    await sendPasswordResetEmail('u@example.test', token, { env, fetch: stubFetch });
    await sendTeamInvitationEmail('u@example.test', token, { env, fetch: stubFetch });

    assert.equal(payloads.length, 3);
    assert.ok(payloads[0].html.includes(`https://app.vectra.example/auth?verifyToken=${encoded}`));
    assert.ok(payloads[0].text.includes(`https://app.vectra.example/auth?verifyToken=${encoded}`));
    assert.ok(payloads[1].html.includes(`https://app.vectra.example/auth?resetToken=${encoded}`));
    assert.ok(payloads[1].text.includes(`https://app.vectra.example/auth?resetToken=${encoded}`));
    assert.ok(payloads[2].html.includes(`https://app.vectra.example/invite/${encoded}`));
    assert.ok(payloads[2].text.includes(`https://app.vectra.example/invite/${encoded}`));
  });
});
