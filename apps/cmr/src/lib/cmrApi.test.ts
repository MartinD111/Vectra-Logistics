import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CmrArchiveSession } from './cmrTenantArchive';
import {
  CmrApiError,
  allocateNextCmrNumber,
  deleteCmrDocument,
  downloadCmrDocumentBlob,
  fetchAndMergeCmrHistory,
  getCmrApiBaseUrl,
  listCmrDocuments,
  mergeCmrHistory,
  uploadCmrDocument,
  type ServerCmrDocument,
} from './cmrApi';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('getCmrApiBaseUrl defaults to localhost:8080 and trims trailing slashes', () => {
  const previous = process.env.NEXT_PUBLIC_API_URL;
  try {
    delete process.env.NEXT_PUBLIC_API_URL;
    assert.equal(getCmrApiBaseUrl(), 'http://localhost:8080');
    process.env.NEXT_PUBLIC_API_URL = 'https://api.vectra.test///';
    assert.equal(getCmrApiBaseUrl(), 'https://api.vectra.test');
    assert.equal(getCmrApiBaseUrl('https://override.test/'), 'https://override.test');
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previous;
  }
});

test('listCmrDocuments sends Bearer token + filters and normalizes response shapes', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    return jsonResponse({
      documents: [
        {
          id: 'srv-doc-1',
          cmr_number: 'MN0000007',
          operator_name: 'Martin Novak',
          cargo_type: 'adr',
          consignee_summary: 'Ljubljana Hub',
          goods_count: 4,
          file_name: 'CMR_MN0000007.pdf',
          created_at: '2026-10-10T09:00:00.000Z',
        },
      ],
    });
  };

  const docs = await listCmrDocuments(
    'jwt-token-1',
    { search: 'Ljubljana', cargoType: 'adr', limit: 25, offset: 0 },
    { baseUrl: 'http://api.test:8080', fetchImpl: mockFetch },
  );

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    'http://api.test:8080/api/v1/cmr/documents?search=Ljubljana&cargo_type=adr&limit=25&offset=0',
  );
  assert.equal(calls[0].init.method, 'GET');
  assert.deepEqual(calls[0].init.headers, { Authorization: 'Bearer jwt-token-1' });
  assert.equal(docs.length, 1);
  assert.equal(docs[0].id, 'srv-doc-1');
  assert.equal(docs[0].cmr_number, 'MN0000007');
  assert.equal(docs[0].goods_count, 4);
});

test('uploadCmrDocument posts multipart FormData with Bearer token and normalizes created record', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    return jsonResponse(
      {
        document: {
          id: 'srv-doc-2',
          cmr_number: 'MN0000008',
          file_name: 'CMR_MN0000008.pdf',
          operator_name: 'Ana Kovač',
          cargo_type: 'frigo',
          consignee_summary: 'Koper Port',
          goods_count: 2,
          created_at: '2026-10-11T10:00:00.000Z',
        },
      },
      201,
    );
  };

  const pdfBlob = new Blob(['%PDF-1.4 test'], { type: 'application/pdf' });
  const created = await uploadCmrDocument(
    'jwt-token-2',
    {
      blob: pdfBlob,
      fileName: 'CMR_MN0000008.pdf',
      cmrNumber: 'MN0000008',
      operatorName: 'Ana Kovač',
      cargoType: 'frigo',
      consigneeSummary: 'Koper Port',
      goodsCount: 2,
      metadata: { plate: 'LJ-123-AB' },
    },
    { baseUrl: 'http://api.test:8080', fetchImpl: mockFetch },
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://api.test:8080/api/v1/cmr/documents');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(calls[0].init.headers, { Authorization: 'Bearer jwt-token-2' });
  assert.ok(calls[0].init.body instanceof FormData);

  const form = calls[0].init.body as FormData;
  const uploadedFile = form.get('file');
  assert.ok(uploadedFile instanceof File);
  assert.equal(uploadedFile.name, 'CMR_MN0000008.pdf');
  assert.equal(form.get('cmr_number'), 'MN0000008');
  assert.equal(form.get('operator_name'), 'Ana Kovač');
  assert.equal(form.get('cargo_type'), 'frigo');
  assert.equal(form.get('consignee_summary'), 'Koper Port');
  assert.equal(form.get('goods_count'), '2');
  assert.equal(form.get('metadata'), JSON.stringify({ plate: 'LJ-123-AB' }));
  assert.equal(created.id, 'srv-doc-2');
  assert.equal(created.cmr_number, 'MN0000008');
});

test('downloadCmrDocumentBlob fetches PDF Blob and surfaces CmrApiError on failure', async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/missing/download')) {
      return jsonResponse({ error: 'Document not found', code: 'not_found' }, 404);
    }
    assert.equal(url, 'http://api.test:8080/api/v1/cmr/documents/doc%2F1/download');
    return new Response(new Blob(['%PDF-remote'], { type: 'application/pdf' }), { status: 200 });
  };

  const blob = await downloadCmrDocumentBlob('jwt-token-3', 'doc/1', {
    baseUrl: 'http://api.test:8080',
    fetchImpl: mockFetch,
  });
  assert.equal(await blob.text(), '%PDF-remote');

  await assert.rejects(
    downloadCmrDocumentBlob('jwt-token-3', 'missing', {
      baseUrl: 'http://api.test:8080',
      fetchImpl: mockFetch,
    }),
    (err: unknown) =>
      err instanceof CmrApiError && err.status === 404 && err.message === 'Document not found',
  );
});

test('deleteCmrDocument sends DELETE and allocateNextCmrNumber posts min_next_seq', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    if (init?.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return jsonResponse({ next_seq: 42, cmr_number: 'MN0000042' });
  };

  await deleteCmrDocument('jwt-token-4', 'srv-doc-9', {
    baseUrl: 'http://api.test:8080',
    fetchImpl: mockFetch,
  });
  const allocated = await allocateNextCmrNumber('jwt-token-4', 40, {
    baseUrl: 'http://api.test:8080',
    fetchImpl: mockFetch,
  });

  assert.equal(calls[0].url, 'http://api.test:8080/api/v1/cmr/documents/srv-doc-9');
  assert.equal(calls[0].init.method, 'DELETE');
  assert.equal(calls[1].url, 'http://api.test:8080/api/v1/cmr/numbers/next');
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.body, JSON.stringify({ min_next_seq: 40 }));
  assert.equal(allocated.nextSeq, 42);
  assert.equal(allocated.cmrNumber, 'MN0000042');
});

test('mergeCmrHistory deduplicates by id/cmr_number and marks storageSource accurately', () => {
  const serverDocs: ServerCmrDocument[] = [
    {
      id: 'srv-1',
      cmr_number: 'MN0000001',
      file_name: 'CMR_MN0000001.pdf',
      operator_name: 'Martin',
      cargo_type: 'general',
      consignee_summary: 'Ljubljana',
      goods_count: 2,
      metadata: null,
      created_at: '2026-10-01T10:00:00.000Z',
    },
    // Duplicate server entry with same cmr_number should be ignored
    {
      id: 'srv-1-dup',
      cmr_number: 'MN0000001',
      file_name: 'CMR_MN0000001.pdf',
      operator_name: 'Martin',
      cargo_type: 'general',
      consignee_summary: 'Ljubljana',
      goods_count: 2,
      metadata: null,
      created_at: '2026-10-01T10:00:00.000Z',
    },
    {
      id: 'srv-4',
      cmr_number: 'MN0000004',
      file_name: 'CMR_MN0000004.pdf',
      operator_name: 'Ana',
      cargo_type: 'adr',
      consignee_summary: 'Celje',
      goods_count: 5,
      metadata: null,
      created_at: '2026-10-04T12:00:00.000Z',
    },
  ];

  const localHistory = [
    // Matches srv-1 by local id === cmr_number (pre-sync legacy entry)
    {
      id: 'MN0000001',
      date: '2026-10-01T10:00:00.000Z',
      user: 'Martin',
      count: 2,
      dest: 'Ljubljana',
      cargoType: 'general',
    },
    // Previously synced entry no longer on server -> preserved as local-only without stale serverId
    {
      id: 'MN0000002',
      serverId: 'srv-deleted-elsewhere',
      storageSource: 'server' as const,
      date: '2026-10-02T09:00:00.000Z',
      user: 'Martin',
      count: 1,
      dest: 'Koper',
      cargoType: 'frigo',
    },
    // Offline-only entry
    {
      id: 'MN0000003',
      date: '2026-10-03T11:00:00.000Z',
      user: 'Martin',
      count: 3,
      dest: 'Maribor',
      cargoType: 'general',
    },
  ];

  const merged = mergeCmrHistory(serverDocs, localHistory);
  assert.deepEqual(
    merged.map((item) => ({
      id: item.id,
      serverId: item.serverId,
      storageSource: item.storageSource,
    })),
    [
      { id: 'MN0000004', serverId: 'srv-4', storageSource: 'server' },
      { id: 'MN0000003', serverId: null, storageSource: 'local' },
      { id: 'MN0000002', serverId: null, storageSource: 'local' },
      { id: 'MN0000001', serverId: 'srv-1', storageSource: 'server' },
    ],
  );
  assert.equal(merged[0].dest, 'Celje');
  assert.equal(merged[3].cmrNumber, 'MN0000001');
});

test('fetchAndMergeCmrHistory preserves session isolation via createCmrSessionGuard', async () => {
  const sessionA: CmrArchiveSession = { userId: 'u-1', companyId: 'co-a', token: 'tok-a' };
  const sessionB: CmrArchiveSession = { userId: 'u-2', companyId: 'co-b', token: 'tok-b' };
  let activeSession: CmrArchiveSession = sessionA;

  let resolveFetch!: (res: Response) => void;
  const pendingFetch: typeof fetch = () =>
    new Promise((resolve) => {
      resolveFetch = resolve;
    });

  // 1. Anonymous session makes zero network calls
  await assert.rejects(
    fetchAndMergeCmrHistory({
      session: { userId: null, companyId: null, token: null },
      getCurrentSession: () => activeSession,
      localHistory: [],
      options: { fetchImpl: pendingFetch },
    }),
    /session is required/i,
  );

  // 2. Switching user/company while request is in flight rejects stale response
  const pendingSync = fetchAndMergeCmrHistory({
    session: sessionA,
    getCurrentSession: () => activeSession,
    localHistory: [{ id: 'LOCAL-1', date: '2026-10-01T00:00:00.000Z', user: 'U1', dest: 'LJ' }],
    options: { baseUrl: 'http://api.test:8080', fetchImpl: pendingFetch },
  });

  activeSession = sessionB;
  resolveFetch(
    jsonResponse({
      documents: [
        {
          id: 'srv-co-a',
          cmr_number: 'COA0000001',
          created_at: '2026-10-05T00:00:00.000Z',
        },
      ],
    }),
  );

  await assert.rejects(pendingSync, /CMR session changed/i);

  // 3. Matching session succeeds and returns merged history
  const activeFetch: typeof fetch = async () =>
    jsonResponse({
      documents: [
        {
          id: 'srv-co-b',
          cmr_number: 'COB0000001',
          operator_name: 'User B',
          consignee_summary: 'Graz',
          goods_count: 1,
          created_at: '2026-10-05T00:00:00.000Z',
        },
      ],
    });

  const synced = await fetchAndMergeCmrHistory({
    session: sessionB,
    getCurrentSession: () => activeSession,
    localHistory: [{ id: 'LOCAL-B', date: '2026-10-01T00:00:00.000Z', user: 'User B', dest: 'Vienna' }],
    options: { baseUrl: 'http://api.test:8080', fetchImpl: activeFetch },
  });

  assert.equal(synced.documents.length, 1);
  assert.deepEqual(
    synced.history.map((h) => [h.id, h.storageSource]),
    [
      ['COB0000001', 'server'],
      ['LOCAL-B', 'local'],
    ],
  );
});
