import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { AddressInfo } from 'node:net';
import { IntakeService, isSupportedAttachment, MAX_ATTACHMENT_BYTES } from './intake.service';
import router from './intake.routes';
import { AppError } from '../../core/errors/AppError';
import { errorHandler } from '../../core/errors/errorHandler';
import { db } from '../../core/db';

const empty = JSON.stringify({ extracted_data: {}, confidence_scores: {}, citations: {} });
const file = (name: string, content: string, mime = 'text/plain') => ({
  originalname: name, buffer: Buffer.from(content), size: Buffer.byteLength(content), mimetype: mime,
}) as Express.Multer.File;

test('company scoped completion has no fabricated fallback and preserves honest provider errors', async () => {
  const failure = new AppError(400, 'No provider configured');
  const failing = new IntakeService(async () => { throw failure; });
  await assert.rejects(failing.analyzeIntake('company-a', { text: 'Analyze' }), error => error === failure);
  const service = new IntakeService(async (companyId, body) => {
    assert.equal(companyId, 'company-a');
    assert.equal((body as { json: boolean }).json, true);
    return { text: empty, provider: 'openai', model: 'test' };
  });
  assert.deepEqual(await service.analyzeIntake('company-a', { text: 'Analyze' }), JSON.parse(empty));
});

test('invalid input and attachment budgets reject before invoking AI', async () => {
  let calls = 0;
  const service = new IntakeService(async () => { calls++; return { text: empty, provider: 'openai', model: 'test' }; });
  for (const body of [{ text: '' }, { text: 3 }, { text: 'x', parsedData: '{bad' }, { text: 'x', parsedData: [null] }, { text: 'x', extra: 'bad' }, { text: 'x'.repeat(6001) }, { text: 'x', parsedData: Array(1001).fill({ n: 1 }) }]) {
    await assert.rejects(service.analyzeIntake('company-a', body), (error: unknown) => error instanceof AppError && error.status === 400);
  }
  await assert.rejects(service.analyzeIntake('', { text: 'x' }));
  await assert.rejects(service.analyzeIntake('a', { text: 'x' }, file('file.pdf', 'x', 'application/pdf')));
  await assert.rejects(service.analyzeIntake('a', { text: 'x' }, file('file.txt', 'x'.repeat(12001))));
  await assert.rejects(service.analyzeIntake('a', { text: 'x' }, { ...file('file.txt', 'x'), size: MAX_ATTACHMENT_BYTES + 1 }));
  await assert.rejects(service.analyzeIntake('a', { text: 'x' }, file('file.json', '{bad')));
  await assert.rejects(service.analyzeIntake('a', { text: 'x' }, file('file.txt', '\u0000binary')));
  await assert.rejects(service.analyzeIntake('a', { text: 'x' }, file('file.xlsx', 'binary', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')));
  assert.equal(calls, 0);
});

test('spreadsheet completion sends parsed rows, never binary workbook bytes', async () => {
  const service = new IntakeService(async (_company, body) => {
    assert.ok((body as { prompt: string }).prompt.includes('Alice'));
    assert.ok(!(body as { prompt: string }).prompt.includes('BINARY_SECRET'));
    return { text: empty, provider: 'openai', model: 'test' };
  });
  await service.analyzeIntake('a', { text: 'x', parsedData: JSON.stringify([{ Client: 'Alice' }]) }, file('file.XLSX', 'BINARY_SECRET', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
  assert.equal(isSupportedAttachment('file.txt', 'application/pdf'), false);
});

test('malformed model outputs, out of range confidence and fabricated citations fail honestly', async () => {
  for (const output of ['not JSON', '{}', JSON.stringify({ extracted_data: { client: 'Alice' }, confidence_scores: { client: 2 }, citations: { client: 'Alice' } }), JSON.stringify({ extracted_data: { client: 'Alice' }, confidence_scores: { client: 0.5 }, citations: { client: 'Invented' } })]) {
    const service = new IntakeService(async () => ({ text: output, provider: 'openai', model: 'test' }));
    await assert.rejects(service.analyzeIntake('a', { text: 'Alice' }), (error: unknown) => error instanceof AppError && error.status === 502);
  }
  const service = new IntakeService(async () => ({ text: JSON.stringify({ extracted_data: { client: 'Alice' }, confidence_scores: { client: 0.5 }, citations: { client: 'Alice' } }), provider: 'openai', model: 'test' }));
  assert.equal((await service.analyzeIntake('a', { text: 'Alice' })).extracted_data.client, 'Alice');
});

test('route authenticates and checks company before attachment parsing; uploads are bounded memory only', async (t) => {
  process.env.JWT_SECRET = 'intake-test-only-secret';
  process.env.DEPLOYMENT_MODE = 'cloud';
  const unscopedUserId = '11111111-1111-4111-8111-111111111111';
  const memberUserId = '22222222-2222-4222-8222-222222222222';
  t.mock.method(db, 'query', async (sql: string, values: unknown[]) => {
    assert.match(sql, /FROM users WHERE id = \$1/);
    return { rows: [{ id: values[0], role: 'dispatcher', company_id: values[0] === unscopedUserId ? null : 'a', is_verified: true }] };
  });
  const app = express();
  app.use('/intake', router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/intake/analyze`;
  try {
    const send = (company?: string | null, bytes = 1, name = 'file.txt') => {
      const data = new FormData();
      data.append('attachment', new Blob(['x'.repeat(bytes)], { type: 'text/plain' }), name);
      return fetch(url, { method: 'POST', body: data, headers: company === undefined ? {} : { Authorization: `Bearer ${jwt.sign({ id: company === null ? unscopedUserId : memberUserId, role: 'dispatcher', company_id: 'forged-company' }, process.env.JWT_SECRET!)}` } });
    };
    assert.equal((await send(undefined, 1, 'file.pdf')).status, 401);
    assert.equal((await send(null, 1, 'file.pdf')).status, 403);
    assert.equal((await send('a', 1, 'file.pdf')).status, 400);
    assert.equal((await send('a', MAX_ATTACHMENT_BYTES + 1)).status, 413);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
