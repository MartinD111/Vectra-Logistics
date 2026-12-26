import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { crmService } from './crm.service';
import { crmRepository } from './crm.repository';
import { projectsRepository } from '../projects/projects.repository';
import { teamRepository } from '../team/team.repository';
import { kpiRepository } from '../kpi/kpi.repository';
import { outlookRepository } from '../outlook/outlook.repository';

const client = (overrides: Partial<Record<string, unknown>> = {}) => ({
  id: 'client-1',
  company_id: 'company-1',
  name: 'Client',
  country: 'SI',
  vat_id: null,
  email: null,
  credit_limit: 1000,
  outstanding_balance: 100,
  default_rate_eur: null,
  notes: null,
  address: null,
  responsible_employee_id: null,
  created_at: new Date(),
  updated_at: new Date(),
  ...overrides,
});

afterEach(() => {
  mock.restoreAll();
});

test('upsertClientProjectLink fails when the target project is outside the company scope', async () => {
  mock.method(crmRepository, 'findClient', async () => client() as any);
  const findProjectMock = mock.method(projectsRepository, 'findProjectForCompany', async () => null);

  await assert.rejects(
    crmService.upsertClientProjectLink('client-1', 'company-1', { project_id: '11111111-1111-4111-8111-111111111111' }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.deepEqual(findProjectMock.mock.calls[0].arguments, ['11111111-1111-4111-8111-111111111111', 'company-1']);
});

test('dashboard risk is a read-only red projection of the authoritative over-limit facts', async () => {
  mock.method(crmRepository, 'findClient', async () => client({ outstanding_balance: 1000 }) as any);
  mock.method(crmRepository, 'getClientDsoDays', async () => null);
  mock.method(crmRepository, 'getClientLastEmailAt', async () => null);
  mock.method(crmRepository, 'countClientOpenLoads', async () => 0);
  mock.method(kpiRepository, 'countOverdueInvoices', async () => 0);

  const result = await crmService.getClientDashboard('client-1', 'company-1');
  assert.equal(result.risk.tier, 'red');
  assert.equal(result.risk.blocked, true);
  assert.equal(result.risk.over_limit, true);
  assert.match(result.risk.reason, /Credit limit/);
  assert.equal(result.metrics.dso_days, null);
});

test('dashboard maps utilisation warning without inventing a block', async () => {
  mock.method(crmRepository, 'findClient', async () => client({ outstanding_balance: 850 }) as any);
  mock.method(crmRepository, 'getClientDsoDays', async () => 22.5);
  mock.method(crmRepository, 'getClientLastEmailAt', async () => null);
  mock.method(crmRepository, 'countClientOpenLoads', async () => 0);
  mock.method(kpiRepository, 'countOverdueInvoices', async () => 0);

  const result = await crmService.getClientDashboard('client-1', 'company-1');
  assert.equal(result.risk.tier, 'amber');
  assert.equal(result.risk.blocked, false);
  assert.equal(result.metrics.dso_days, 22.5);
});

test('foreign or missing client evidence is not disclosed', async () => {
  const findClientMock = mock.method(crmRepository, 'findClient', async () => null);
  await assert.rejects(
    crmService.getClientEmails('foreign-client', 'company-1'),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.deepEqual(findClientMock.mock.calls[0].arguments, ['foreign-client', 'company-1']);
});

test('email evidence is ordered persisted sent mail and never triggers Outlook sync', async () => {
  mock.method(crmRepository, 'findClient', async () => client() as any);
  mock.method(crmRepository, 'listClientEmailEvidence', async () => [{
    id: 'email-1', sender_email: 'dispatch@example.com', recipient_emails: ['billing@client.example'],
    subject: 'Invoice', body_preview: 'Plain text', received_at: '2026-10-15T12:00:00.000Z', synced_at: '2026-10-15T12:01:00.000Z',
  }]);
  mock.method(outlookRepository, 'find', async () => ({
    id: 'connection-1', status: 'connected', creds: { demo: false, email: 'dispatch@example.com' },
    connected_at: new Date(), last_sync_at: new Date('2026-10-15T12:01:00.000Z'),
  }));

  const result = await crmService.getClientEmails('client-1', 'company-1');
  assert.equal(result.source.status, 'connected');
  assert.equal(result.emails[0].body_preview, 'Plain text');
  assert.equal(result.emails[0].subject, 'Invoice');
});

test('load evidence accepts scalar and array client relations and only counts active statuses', async () => {
  mock.method(crmRepository, 'findClient', async () => client() as any);
  mock.method(crmRepository, 'listClientLoadEvidence', async () => [
    { id: 'load-1', collection_id: 'loads', props: { client: 'client-1', status: 'assigned', load_number: 'L-1', agreed_rate: 100 }, updated_at: new Date() },
    { id: 'load-2', collection_id: 'loads', props: { client: ['client-1'], status: 'completed', load_number: 'L-2' }, updated_at: new Date() },
    { id: 'load-3', collection_id: 'loads', props: { client: ['other-client'], status: 'in_transit' }, updated_at: new Date() },
  ]);
  mock.method(crmRepository, 'countClientOpenLoads', async () => 1);

  const result = await crmService.getClientLoads('client-1', 'company-1');
  assert.equal(result.loads.length, 2);
  assert.equal(result.open_count, 1);
  assert.deepEqual(result.loads.map((load) => load.id), ['load-1', 'load-2']);
});

test('dashboard maps a low-utilisation client green and malformed credit facts unavailable', async () => {
  mock.method(crmRepository, 'findClient', async () => client({ outstanding_balance: 100 }) as any);
  mock.method(crmRepository, 'getClientDsoDays', async () => null);
  mock.method(crmRepository, 'getClientLastEmailAt', async () => null);
  mock.method(crmRepository, 'countClientOpenLoads', async () => 0);
  mock.method(kpiRepository, 'countOverdueInvoices', async () => 0);
  assert.equal((await crmService.getClientDashboard('client-1', 'company-1')).risk.tier, 'green');

  mock.restoreAll();
  mock.method(crmRepository, 'findClient', async () => client({ credit_limit: Number.NaN }) as any);
  mock.method(crmRepository, 'getClientDsoDays', async () => null);
  mock.method(crmRepository, 'getClientLastEmailAt', async () => null);
  mock.method(crmRepository, 'countClientOpenLoads', async () => 0);
  mock.method(kpiRepository, 'countOverdueInvoices', async () => 0);
  assert.equal((await crmService.getClientDashboard('client-1', 'company-1')).risk.tier, 'unavailable');
});

test('import skips an existing tenant VAT without overwriting it and continues with valid rows', async () => {
  mock.method(crmRepository, 'findClientByVatId', async () => client({ id: 'existing-client', vat_id: 'SI123' }) as any);
  const create = mock.method(crmRepository, 'createClient', async (_companyId: string, input: any) => client({ id: 'new-client', ...input }) as any);

  const result = await crmService.importClients('company-1', [
    { source_row: 2, values: { name: 'Existing', country: 'SI', vat_id: 'SI123' } },
    { source_row: 3, values: { name: 'New', country: 'AT' } },
    { source_row: 4, values: { name: '', country: 'SI' } },
  ]);

  assert.equal(result.created, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.results[0].status, 'skipped');
  assert.equal(result.results[0].row, 2);
  assert.match(result.results[0].reason ?? '', /already exists/);
  assert.equal(create.mock.calls.length, 1);
  assert.equal(create.mock.calls[0].arguments[1].name, 'New');
});

test('import retains worksheet rows after preview filters earlier invalid rows', async () => {
  mock.method(crmRepository, 'findClientByVatId', async () => client({ vat_id: 'SI123' }) as any);
  const create = mock.method(crmRepository, 'createClient', async (_companyId: string, input: any) => client({ ...input }) as any);

  const result = await crmService.importClients('company-1', [
    { source_row: 4, values: { name: 'Created', country: 'AT' } },
    { source_row: 5, values: { name: 'Duplicate', country: 'SI', vat_id: 'SI123' } },
  ]);

  assert.deepEqual(result.results.map((entry) => [entry.row, entry.status]), [[4, 'created'], [5, 'skipped']]);
  assert.equal(create.mock.calls.length, 1);
});

test('import rejects malformed worksheet row envelopes before attempting creates', async () => {
  const create = mock.method(crmRepository, 'createClient', async () => client() as any);
  await assert.rejects(
    crmService.importClients('company-1', [{ source_row: 0, values: { name: 'No row', country: 'SI' } }]),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  await assert.rejects(
    crmService.importClients('company-1', [{ values: { name: 'Missing row', country: 'SI' } }]),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 400,
  );
  assert.equal(create.mock.calls.length, 0);
});

test('import isolates per-row lookup/insert failures without aborting valid rows', async () => {
  mock.method(crmRepository, 'findClientByVatId', async (vatId: string) => {
    if (vatId === 'SI999') throw new Error('Transient lookup failure');
    return null;
  });
  let createCalls = 0;
  mock.method(crmRepository, 'createClient', async (_companyId: string, input: any) => {
    createCalls += 1;
    if (input.name === 'Fail Insert') throw new Error('DB constraint error');
    return client({ id: `client-${createCalls}`, ...input }) as any;
  });

  const result = await crmService.importClients('company-1', [
    { source_row: 2, values: { name: 'Lookup Error', country: 'SI', vat_id: 'SI999' } },
    { source_row: 3, values: { name: 'Fail Insert', country: 'SI' } },
    { source_row: 4, values: { name: 'Valid Client', country: 'AT' } },
  ]);

  assert.equal(result.created, 1);
  assert.equal(result.failed, 2);
  assert.equal(result.skipped, 0);
  assert.deepEqual(
    result.results.map((r) => [r.row, r.status, r.reason ?? null]),
    [
      [2, 'failed', 'Transient lookup failure'],
      [3, 'failed', 'DB constraint error'],
      [4, 'created', null],
    ],
  );
});

test('createClient and updateClient reject responsible_employee_id outside the company', async () => {
  const employeeId = '22222222-2222-4222-8222-222222222222';
  const findMember = mock.method(teamRepository, 'findMember', async () => null);
  const create = mock.method(crmRepository, 'createClient', async () => client() as any);
  const update = mock.method(crmRepository, 'updateClient', async () => client() as any);

  await assert.rejects(
    crmService.createClient('company-1', { name: 'Acme', country: 'SI', responsible_employee_id: employeeId }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  await assert.rejects(
    crmService.updateClient('client-1', 'company-1', { responsible_employee_id: employeeId }),
    (error: unknown) => error instanceof Error && (error as { status?: number }).status === 404,
  );
  assert.equal(findMember.mock.calls.length, 2);
  assert.equal(create.mock.calls.length, 0);
  assert.equal(update.mock.calls.length, 0);
});

test('createClient and updateClient accept responsible_employee_id belonging to the company', async () => {
  const employeeId = '22222222-2222-4222-8222-222222222222';
  mock.method(teamRepository, 'findMember', async () => ({ id: employeeId } as any));
  const create = mock.method(crmRepository, 'createClient', async (_c: string, input: any) => client(input) as any);
  const update = mock.method(crmRepository, 'updateClient', async (_id: string, _c: string, patch: any) => client(patch) as any);

  const created = await crmService.createClient('company-1', {
    name: 'Acme', country: 'SI', responsible_employee_id: employeeId,
  });
  const updated = await crmService.updateClient('client-1', 'company-1', {
    responsible_employee_id: employeeId,
  });

  assert.equal(created.responsible_employee_id, employeeId);
  assert.equal(updated.responsible_employee_id, employeeId);
  assert.equal(create.mock.calls.length, 1);
  assert.equal(update.mock.calls.length, 1);
});
