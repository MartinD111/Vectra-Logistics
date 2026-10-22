import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'node:net';
import { db } from '../../core/db';
import { projectsRepository } from './projects.repository';
import { projectsService } from './projects.service';
import router from './projects.routes';
import { errorHandler } from '../../core/errors/errorHandler';

afterEach(() => mock.restoreAll());

test('navigation summary projects all metadata branches with tenant and archive filters and strips payloads', async () => {
  const queries: { sql: string; values: unknown[] }[] = [];
  mock.method(db, 'query', async (sql: string, values: unknown[]) => {
    queries.push({ sql, values });
    const extra = { config: { secret: 'not-navigation' }, header_settings: { secret: true } };
    if (sql.includes('FROM projects WHERE')) return { rows: [{ id: 'p', name: 'Project', folder_id: 'f', ...extra }] };
    if (sql.includes('FROM programs pr')) return { rows: [{ id: 'pr', name: 'Program', project_id: 'p', ...extra }] };
    if (sql.includes('FROM project_pages pg')) return { rows: [{ id: 'pg', title: 'Page', project_id: 'p', parent_page_id: 'parent', ...extra }] };
    return { rows: [{ id: 'f', name: 'Folder', icon: 'folder', parent_id: null, ...extra }] };
  });
  const summary = await projectsRepository.navigationSummary('company-a');
  assert.equal(queries.length, 4);
  for (const query of queries) {
    assert.deepEqual(query.values, ['company-a']);
    assert.match(query.sql, /company_id = \$1/);
    assert.match(query.sql, /archived_at IS NULL/);
    assert.doesNotMatch(query.sql, /SELECT\s+\*|config|header_settings/i);
  }
  assert.match(queries[1].sql, /p\.company_id = \$1/);
  assert.match(queries[2].sql, /pg\.company_id = \$1/);
  assert.match(queries[2].sql, /p\.company_id = \$1/);
  assert.deepEqual(summary, {
    projects: [{ id: 'p', name: 'Project', folder_id: 'f' }],
    programs: [{ id: 'pr', name: 'Program', project_id: 'p' }],
    pages: [{ id: 'pg', title: 'Page', project_id: 'p', parent_page_id: 'parent' }],
    folders: [{ id: 'f', name: 'Folder', icon: 'folder', parent_id: null }],
  });
  assert.ok(!JSON.stringify(summary).includes('secret'));
});

test('summary HTTP route authenticates and rejects absent tenant before queries; static path is not project id', async () => {
  process.env.JWT_SECRET = 'navigation-summary-test-secret';
  process.env.DEPLOYMENT_MODE = 'cloud';
  const queries: unknown[][] = [];
  const unscopedUserId = '11111111-1111-4111-8111-111111111111';
  const memberUserId = '22222222-2222-4222-8222-222222222222';
  const membershipReads: unknown[] = [];
  mock.method(db, 'query', async (sql: string, values: unknown[]) => {
    if (sql.includes('FROM users WHERE id = $1')) {
      membershipReads.push(values[0]);
      return { rows: [{ id: values[0], role: 'dispatcher', company_id: values[0] === unscopedUserId ? null : 'company-a', is_verified: true }] };
    }
    queries.push(values);
    return { rows: [] };
  });
  assert.throws(() => projectsService.navigationSummary(''), error => (error as { status: number }).status === 403);
  const app = express();
  app.use('/projects', router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/projects/navigation-summary`;
  try {
    assert.equal((await fetch(url)).status, 401);
    const authorization = (company: string | null) => ({ Authorization: `Bearer ${jwt.sign({ id: company === null ? unscopedUserId : memberUserId, role: 'admin', company_id: 'forged-company' }, process.env.JWT_SECRET!)}` });
    assert.equal((await fetch(url, { headers: authorization(null) })).status, 403);
    assert.equal(queries.length, 0);
    const response = await fetch(url, { headers: authorization('company-a') });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { navigation: { projects: [], programs: [], pages: [], folders: [] } });
    assert.deepEqual(queries, Array(4).fill(['company-a']));
    assert.deepEqual(membershipReads, [unscopedUserId, memberUserId]);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
