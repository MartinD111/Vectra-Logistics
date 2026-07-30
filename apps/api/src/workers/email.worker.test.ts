import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { outlookRepository } from '../domains/outlook/outlook.repository';
import { outlookService } from '../domains/outlook/outlook.service';
import { runEmailSyncSweep } from './email.worker';

afterEach(() => {
  mock.restoreAll();
});

test('runEmailSyncSweep logs a rejected per-company sync exactly once, with company id and reason, and never throws', async () => {
  mock.method(outlookRepository, 'listConnectedMailboxes', async () => [
    { company_id: 'company-1', credentials_json: '{}', last_sync_at: null },
    { company_id: 'company-2', credentials_json: '{}', last_sync_at: null },
  ]);
  mock.method(outlookService, 'syncEmails', async (companyId: string) => {
    if (companyId === 'company-1') throw new Error('refresh failed');
    return { synced: 3 };
  });
  const errorMock = mock.method(console, 'error', () => {});

  await assert.doesNotReject(async () => runEmailSyncSweep());

  assert.equal(errorMock.mock.calls.length, 1);
  const [message, detail] = errorMock.mock.calls[0]!.arguments;
  assert.match(String(message), /company-1/);
  assert.match(String(detail), /refresh failed/);
});

test('runEmailSyncSweep never calls console.error when every mailbox sync resolves', async () => {
  mock.method(outlookRepository, 'listConnectedMailboxes', async () => [
    { company_id: 'company-1', credentials_json: '{}', last_sync_at: null },
    { company_id: 'company-2', credentials_json: '{}', last_sync_at: null },
  ]);
  mock.method(outlookService, 'syncEmails', async () => ({ synced: 1 }));
  const errorMock = mock.method(console, 'error', () => {});

  await runEmailSyncSweep();

  assert.equal(errorMock.mock.calls.length, 0);
});

test('runEmailSyncSweep with no connected mailboxes never calls syncEmails and returns without error', async () => {
  mock.method(outlookRepository, 'listConnectedMailboxes', async () => []);
  const syncEmailsMock = mock.method(outlookService, 'syncEmails', async () => ({ synced: 0 }));

  await assert.doesNotReject(async () => runEmailSyncSweep());

  assert.equal(syncEmailsMock.mock.calls.length, 0);
});
