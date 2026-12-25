import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  buildAssignmentErrorPresentation,
  buildQuickAssignInput,
  MISSING_LOAD_ID_MESSAGE,
} from './QuickAssignSafety';

const modalSource = readFileSync(join(__dirname, 'LoadAssignmentModal.tsx'), 'utf8');
const dispatchSource = readFileSync(join(__dirname, '../../app/w/[slug]/(routes)/dispatch/page.tsx'), 'utf8');

test('Quick Assign sends the selected persisted load UUID, never its display reference', () => {
  const input = buildQuickAssignInput({
    loadId: 'f5bbfe3a-788d-4ef8-a16e-d806ebebc293',
    clientId: 'client-1',
    loadAmount: 2500,
    carrierName: '',
    carrierEmail: '',
    driverName: '',
    driverEmail: '',
  });

  assert.deepEqual(input, {
    load_id: 'f5bbfe3a-788d-4ef8-a16e-d806ebebc293',
    client_id: 'client-1',
    load_amount: 2500,
  });
  assert.equal('load_number' in (input ?? {}), false);
  assert.match(dispatchSource, /loadId=\{assigningLoad\.id\}/);
});

test('missing load identity shows the approved text and exits before the API call', () => {
  assert.equal(buildQuickAssignInput({
    loadId: null,
    clientId: 'client-1',
    loadAmount: 2500,
    carrierName: '',
    carrierEmail: '',
    driverName: '',
    driverEmail: '',
  }), null);
  assert.equal(MISSING_LOAD_ID_MESSAGE, 'This load could not be verified. Refresh the dispatch list before assigning.');
  assert.ok(modalSource.includes('{MISSING_LOAD_ID_MESSAGE}'));
  const invalidInputGuard = modalSource.indexOf('if (!actionInput)');
  const apiInvocation = modalSource.indexOf('actionsApi.invoke(');
  assert.ok(invalidInputGuard >= 0 && invalidInputGuard < apiInvocation);
});

test('overdue and unavailable credit responses keep server reason, minimum facts, and approved next steps', () => {
  const overdue = buildAssignmentErrorPresentation(
    'credit_overdue',
    { overdue_count: 2, invoice_id: 'private-invoice-id' },
    'An overdue invoice blocks assignment',
    403,
  );
  assert.equal(overdue.title, 'Assignment blocked');
  assert.equal(overdue.reason, 'An overdue invoice blocks assignment');
  assert.deepEqual(overdue.facts, ['Overdue invoices: 2']);
  assert.equal(
    overdue.nextStep,
    'Settle the overdue invoice or ask an authorized billing/admin user to record a formal waiver, then retry.',
  );
  assert.equal(JSON.stringify(overdue).includes('private-invoice-id'), false);

  const missing = buildAssignmentErrorPresentation(
    'credit_data_unavailable',
    { field: 'client' },
    'Client credit data is unavailable',
    403,
  );
  assert.equal(missing.reason, 'Client credit data is unavailable');
  assert.deepEqual(missing.facts, ['Unavailable credit data: client']);
  assert.equal(missing.nextStep, 'Ask billing/admin to correct the client\'s credit records, then retry.');
  assert.match(modalSource, /role="alert"/);
  assert.match(modalSource, /\{assignmentError\.reason\}/);
  assert.match(modalSource, /\{assignmentError\.facts\.map/);
});

test('only a succeeded server invocation sets success; failed and unconfirmed states retain the dialog', () => {
  const statusCheck = modalSource.indexOf("if (response.invocation.status !== 'succeeded')");
  const success = modalSource.indexOf('setAssignedSuccess(true)');
  const closeAfterSuccess = modalSource.indexOf('setTimeout(() => {', success);
  assert.ok(statusCheck >= 0 && statusCheck < success);
  assert.ok(closeAfterSuccess > success);
  assert.match(modalSource, /response\.invocation\.error_code/);
  assert.match(modalSource, /<VxDrawer/);
  assert.match(modalSource, /grid grid-cols-1 sm:grid-cols-2/);
});

test('Quick Assign omits blank optional fields and trims the supplied ones', () => {
  const input = buildQuickAssignInput({
    loadId: 'f5bbfe3a-788d-4ef8-a16e-d806ebebc293',
    clientId: 'client-1', loadAmount: 0,
    carrierName: '  Carrier  ', carrierEmail: ' ', driverName: '', driverEmail: ' d@example.com ',
  });
  assert.deepEqual(input, {
    load_id: 'f5bbfe3a-788d-4ef8-a16e-d806ebebc293', client_id: 'client-1', load_amount: 0,
    carrier_name: 'Carrier', driver_email: 'd@example.com',
  });
});
