process.env.DEPLOYMENT_MODE = 'cloud';
process.env.JWT_SECRET = 'auth-controller-email-tests-only';

import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { db } from '../core/db';
import { mailer } from '../core/email/mailer';
import { forgotPassword, signup } from './authController';

afterEach(() => mock.restoreAll());

const baseSignupBody = {
  email: ' NewUser@Example.Test ',
  password: 'valid-password-123',
  first_name: 'Ada',
  last_name: 'Lovelace',
  role: 'carrier',
  company_name: 'Ada Freight',
};

function makeResponse() {
  const result = { status: 200, body: {} as Record<string, unknown> };
  const res = {
    status(value: number) {
      result.status = value;
      return res;
    },
    json(value: Record<string, unknown>) {
      result.body = value;
      return res;
    },
  };
  return { res: res as unknown as Response, result };
}

describe('authController transactional email wiring', () => {
  it('signup sends verification email with normalized email and persisted token without leaking token in response', async () => {
    const queries: { sql: string; params?: unknown[] }[] = [];
    const client = {
      async query(sql: string, params?: unknown[]) {
        queries.push({ sql, params });
        if (sql.includes('INSERT INTO companies')) {
          return { rows: [{ id: '10000000-0000-4000-8000-000000000010' }] };
        }
        if (sql.includes('INSERT INTO users')) {
          return {
            rows: [
              {
                id: '20000000-0000-4000-8000-000000000010',
                email: 'newuser@example.test',
                first_name: 'Ada',
                last_name: 'Lovelace',
                role: 'admin',
              },
            ],
          };
        }
        return { rows: [] };
      },
      release: mock.fn(),
    };

    mock.method(db, 'connect', async () => client);
    mock.method(db, 'query', async () => ({ rows: [] }));
    mock.method(bcrypt, 'hash', async () => 'hashed-pw');

    const sent: Array<{ email: string; token: string }> = [];
    mock.method(mailer, 'sendVerificationEmail', async (email: string, token: string) => {
      sent.push({ email, token });
      return { delivered: true, provider: 'resend' as const, status: 200 };
    });

    const { res, result } = makeResponse();
    await signup({ body: baseSignupBody } as Request, res);

    assert.equal(result.status, 201);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].email, 'newuser@example.test');

    const tokenInsert = queries.find((entry) => entry.sql.includes('INSERT INTO auth_tokens'));
    assert.ok(tokenInsert);
    assert.equal(sent[0].token, tokenInsert.params?.[1]);
    assert.equal(JSON.stringify(result.body).includes(sent[0].token), false);
  });

  it('signup preserves 201 commit when email delivery fails or throws and never logs the token', async () => {
    const queries: { sql: string; params?: unknown[] }[] = [];
    const client = {
      async query(sql: string, params?: unknown[]) {
        queries.push({ sql, params });
        if (sql.includes('INSERT INTO companies')) {
          return { rows: [{ id: '10000000-0000-4000-8000-000000000011' }] };
        }
        if (sql.includes('INSERT INTO users')) {
          return {
            rows: [
              {
                id: '20000000-0000-4000-8000-000000000011',
                email: 'newuser@example.test',
                first_name: 'Ada',
                last_name: 'Lovelace',
                role: 'admin',
              },
            ],
          };
        }
        return { rows: [] };
      },
      release: mock.fn(),
    };

    const warnings: unknown[][] = [];
    mock.method(console, 'warn', (...args: unknown[]) => warnings.push(args));
    mock.method(db, 'connect', async () => client);
    mock.method(db, 'query', async () => ({ rows: [] }));
    mock.method(bcrypt, 'hash', async () => 'hashed-pw');

    let capturedToken = '';
    mock.method(mailer, 'sendVerificationEmail', async (_email: string, token: string) => {
      capturedToken = token;
      throw new Error(`provider failed for token=${token}`);
    });

    const { res, result } = makeResponse();
    await signup({ body: baseSignupBody } as Request, res);

    assert.equal(result.status, 201);
    assert.equal(queries.some((entry) => entry.sql === 'COMMIT'), true);
    assert.equal(queries.some((entry) => entry.sql === 'ROLLBACK'), false);
    assert.ok(capturedToken);
    assert.equal(warnings.length, 1);
    assert.equal(warnings.flat().map(String).join(' ').includes(capturedToken), false);
  });

  it('forgotPassword sends reset email with lowercased email and persisted token for registered user', async () => {
    const queries: { sql: string; params?: unknown[] }[] = [];
    const client = {
      async query(sql: string, params?: unknown[]) {
        queries.push({ sql, params });
        return { rows: [] };
      },
      release: mock.fn(),
    };

    mock.method(db, 'query', async () => ({ rows: [{ id: 'user-reset-1' }] }));
    mock.method(db, 'connect', async () => client);

    const sent: Array<{ email: string; token: string }> = [];
    mock.method(mailer, 'sendPasswordResetEmail', async (email: string, token: string) => {
      sent.push({ email, token });
      return { delivered: true, provider: 'postmark' as const, status: 200 };
    });

    const { res, result } = makeResponse();
    await forgotPassword({ body: { email: '  Driver@Example.Test  ' } } as Request, res);

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, {
      message: 'If that email is registered, you will receive a reset link',
    });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].email, 'driver@example.test');
    const tokenInsert = queries.find((entry) => entry.sql.includes('INSERT INTO auth_tokens'));
    assert.ok(tokenInsert);
    assert.equal(sent[0].token, tokenInsert.params?.[1]);
    assert.equal(JSON.stringify(result.body).includes(sent[0].token), false);
  });

  it('forgotPassword hides unknown accounts and delivery failures behind the same neutral 200 response', async () => {
    const warnings: unknown[][] = [];
    mock.method(console, 'warn', (...args: unknown[]) => warnings.push(args));

    mock.method(db, 'query', async () => ({ rows: [] }));
    const sendSpy = mock.method(mailer, 'sendPasswordResetEmail', async () => ({
      delivered: true,
      provider: 'none' as const,
    }));

    const unknownRes = makeResponse();
    await forgotPassword({ body: { email: 'missing@example.test' } } as Request, unknownRes.res);
    assert.equal(unknownRes.result.status, 200);
    assert.equal(sendSpy.mock.callCount(), 0);

    mock.restoreAll();
    const failWarnings: unknown[][] = [];
    mock.method(console, 'warn', (...args: unknown[]) => failWarnings.push(args));
    mock.method(db, 'query', async () => ({ rows: [{ id: 'user-reset-2' }] }));
    mock.method(db, 'connect', async () => ({
      async query() {
        return { rows: [] };
      },
      release: mock.fn(),
    }));

    let failedToken = '';
    mock.method(mailer, 'sendPasswordResetEmail', async (_email: string, token: string) => {
      failedToken = token;
      return { delivered: false, provider: 'sendgrid' as const, status: 500, reason: 'http_500' };
    });

    const failedRes = makeResponse();
    await forgotPassword({ body: { email: 'known@example.test' } } as Request, failedRes.res);
    assert.equal(failedRes.result.status, 200);
    assert.deepEqual(failedRes.result.body, unknownRes.result.body);
    assert.ok(failedToken);
    assert.equal(failWarnings.length, 1);
    assert.equal(failWarnings.flat().map(String).join(' ').includes(failedToken), false);
  });
});
