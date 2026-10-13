import test from 'node:test';
import assert from 'node:assert/strict';
import { emlBlob, printHtml } from './docExport';

test('document helpers import and create Outlook draft without loading canvas/PDF libraries', async () => {
  assert.equal(require.cache[require.resolve('html2canvas')], undefined);
  assert.equal(require.cache[require.resolve('jspdf')], undefined);
  const draft = emlBlob('<p>Hello</p>', { to: 'client@example.com', cc: 'ops@example.com', subject: 'Delivery' });
  assert.equal(draft.type, 'message/rfc822');
  assert.equal(await draft.text(), 'To: client@example.com\r\nCc: ops@example.com\r\nSubject: Delivery\r\nX-Unsent: 1\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<html><body><p>Hello</p></body></html>');
  assert.doesNotThrow(() => printHtml('<p>Hello</p>'));
  assert.equal(require.cache[require.resolve('html2canvas')], undefined);
  assert.equal(require.cache[require.resolve('jspdf')], undefined);
});

test('empty Outlook headers retain synchronous Blob API and default draft headers', async () => {
  const draft = emlBlob('', {});
  assert.ok(draft instanceof Blob);
  assert.equal(await draft.text(), 'X-Unsent: 1\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<html><body></body></html>');
});
