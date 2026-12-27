import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { db } from '../config/db';
import { getDocuments } from './documentsController';

describe('documentsController.getDocuments', () => {
  it('returns 403 when user has no company_id', async () => {
    let statusCode = 0;
    let body: unknown = null;
    await getDocuments(
      { user: { id: 'u-1', role: 'admin', company_id: null }, query: {} } as any,
      {
        status(code: number) { statusCode = code; return this; },
        json(payload: unknown) { body = payload; return this; },
      } as any,
    );
    assert.equal(statusCode, 403);
    assert.deepEqual(body, { error: 'No company associated' });
  });

  it('queries tenant-scoped documents without nonexistent booking_id or created_by columns', async () => {
    const originalQuery = db.query;
    let capturedSql = '';
    let capturedParams: unknown[] = [];

    db.query = (async (sql: string, params?: unknown[]) => {
      capturedSql = sql;
      capturedParams = params ?? [];
      return { rows: [{ id: 'doc-1', document_type: 'cmr', company_id: 'comp-1' }] };
    }) as typeof db.query;

    try {
      let statusCode = 0;
      let body: unknown = null;
      await getDocuments(
        {
          user: { id: 'u-1', role: 'admin', company_id: 'comp-1' },
          query: { doc_type: 'cmr', license_plate: 'LJ-123' },
        } as any,
        {
          status(code: number) { statusCode = code; return this; },
          json(payload: unknown) { body = payload; return this; },
        } as any,
      );

      assert.equal(statusCode, 200);
      assert.deepEqual(body, [{ id: 'doc-1', document_type: 'cmr', company_id: 'comp-1' }]);
      assert.doesNotMatch(capturedSql, /booking_id|created_by/);
      assert.match(capturedSql, /WHERE d\.company_id = \$1/);
      assert.deepEqual(capturedParams, ['comp-1', '%LJ-123%', 'cmr']);
    } finally {
      db.query = originalQuery;
    }
  });
});
