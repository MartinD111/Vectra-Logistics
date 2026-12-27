import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import http, { type Server } from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import { db } from '../../core/db';
import { app } from '../../server';

const companyA = randomUUID();
const companyB = randomUUID();

const adminA = randomUUID();
const dispatcherA = randomUUID();
const logistA = randomUUID();
const financeA = randomUUID();
const carrierA = randomUUID();
const shipperA = randomUUID();
const viewerA = randomUUID();
const driverA = randomUUID();
const noCompanyUser = randomUUID();
const adminB = randomUUID();

const sampleLoadId = randomUUID();
const sampleShipmentId = randomUUID();

const validPdfBytes = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'ascii',
);
const secondPdfBytes = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n%%EOF\n',
  'ascii',
);

let server: Server;
let baseUrl: string;

function tokenFor(userId: string, role: string, companyId: string | null): string {
  return jwt.sign(
    { id: userId, role, company_id: companyId, tv: 0, is_verified: true },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', expiresIn: '1 hour' },
  );
}

async function listDiskFilesForCompany(companyId: string): Promise<string[]> {
  const dir = path.resolve(process.cwd(), 'uploads/private-cmr', companyId);
  if (!existsSync(dir)) return [];
  return readdir(dir);
}

async function uploadPdf(
  token: string,
  fields: Record<string, string>,
  bytes: Buffer,
  fileName = 'cmr.pdf',
  mimeType = 'application/pdf',
): Promise<Response> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  form.set('file', new Blob([new Uint8Array(bytes)], { type: mimeType }), fileName);
  return fetch(`${baseUrl}/api/v1/cmr/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
}

before(async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test');

  await db.query(
    `INSERT INTO companies (id, name, country)
     VALUES ($1, 'CMR Archive Co A', 'SI'), ($2, 'CMR Archive Co B', 'AT')`,
    [companyA, companyB],
  );

  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES
       ($1, $11, $13, 'unused', 'Admin', 'A', 'admin', TRUE),
       ($2, $11, $14, 'unused', 'Disp', 'A', 'dispatcher', TRUE),
       ($3, $11, $15, 'unused', 'Logist', 'A', 'logist', TRUE),
       ($4, $11, $16, 'unused', 'Fin', 'A', 'finance', TRUE),
       ($5, $11, $17, 'unused', 'Car', 'A', 'carrier', TRUE),
       ($6, $11, $18, 'unused', 'Ship', 'A', 'shipper', TRUE),
       ($7, $11, $19, 'unused', 'View', 'A', 'viewer', TRUE),
       ($8, $11, $20, 'unused', 'Drv', 'A', 'driver', TRUE),
       ($9, NULL, $21, 'unused', 'No', 'Co', 'admin', TRUE),
       ($10, $12, $22, 'unused', 'Admin', 'B', 'admin', TRUE)`,
    [
      adminA,
      dispatcherA,
      logistA,
      financeA,
      carrierA,
      shipperA,
      viewerA,
      driverA,
      noCompanyUser,
      adminB,
      companyA,
      companyB,
      `cmr-admin-a-${adminA}@example.invalid`,
      `cmr-disp-a-${dispatcherA}@example.invalid`,
      `cmr-logist-a-${logistA}@example.invalid`,
      `cmr-fin-a-${financeA}@example.invalid`,
      `cmr-car-a-${carrierA}@example.invalid`,
      `cmr-ship-a-${shipperA}@example.invalid`,
      `cmr-view-a-${viewerA}@example.invalid`,
      `cmr-drv-a-${driverA}@example.invalid`,
      `cmr-noco-${noCompanyUser}@example.invalid`,
      `cmr-admin-b-${adminB}@example.invalid`,
    ],
  );

  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await rm(path.resolve(process.cwd(), 'uploads/private-cmr', companyA), {
    recursive: true,
    force: true,
  });
  await rm(path.resolve(process.cwd(), 'uploads/private-cmr', companyB), {
    recursive: true,
    force: true,
  });
  await db.query('DELETE FROM activity_events WHERE tenant_id = ANY($1::uuid[])', [
    [companyA, companyB],
  ]);
  await db.query('DELETE FROM cmr_documents WHERE company_id = ANY($1::uuid[])', [
    [companyA, companyB],
  ]);
  await db.query('DELETE FROM cmr_number_counters WHERE company_id = ANY($1::uuid[])', [
    [companyA, companyB],
  ]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
    [
      adminA,
      dispatcherA,
      logistA,
      financeA,
      carrierA,
      shipperA,
      viewerA,
      driverA,
      noCompanyUser,
      adminB,
    ],
  ]);
  await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[companyA, companyB]]);
  await db.end();
});

test('unauthenticated and company-less callers are rejected before accessing CMR archive', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/v1/cmr/documents`);
  assert.equal(unauthRes.status, 401);

  const noCoToken = tokenFor(noCompanyUser, 'admin', null);
  const noCoRes = await fetch(`${baseUrl}/api/v1/cmr/documents`, {
    headers: { Authorization: `Bearer ${noCoToken}` },
  });
  assert.equal(noCoRes.status, 403);
});

test('magic-byte spoofed uploads are rejected with 415 and leave no orphan files on disk', async () => {
  const dispToken = tokenFor(dispatcherA, 'dispatcher', companyA);

  const spoofRes = await uploadPdf(
    dispToken,
    { cmr_number: 'SPOOF-001', operator_name: 'Janez' },
    Buffer.from('<html><script>alert("xss")</script></html>', 'utf8'),
    'spoofed.pdf',
    'application/pdf',
  );
  assert.equal(spoofRes.status, 415);

  const emptyNameRes = await uploadPdf(
    dispToken,
    { cmr_number: '   ' },
    validPdfBytes,
    'blank.pdf',
  );
  assert.equal(emptyNameRes.status, 400);

  const tooLongRes = await uploadPdf(
    dispToken,
    { cmr_number: 'X'.repeat(81) },
    validPdfBytes,
    'long.pdf',
  );
  assert.equal(tooLongRes.status, 400);

  const files = await listDiskFilesForCompany(companyA);
  assert.equal(files.length, 0);
});

test('upload, filterable list, duplicate 409 conflict, authenticated download, static 403 block, and cross-tenant 404 isolation', async () => {
  const dispToken = tokenFor(dispatcherA, 'dispatcher', companyA);
  const logistToken = tokenFor(logistA, 'logist', companyA);
  const viewerToken = tokenFor(viewerA, 'viewer', companyA);
  const driverToken = tokenFor(driverA, 'driver', companyA);
  const adminBToken = tokenFor(adminB, 'admin', companyB);

  // 1. Upload first CMR as dispatcherA with traversal filename to prove disk path ignores client filename
  const upload1Res = await uploadPdf(
    dispToken,
    {
      cmr_number: 'OP0000001',
      operator_name: 'Janez Novak',
      cargo_type: 'adr',
      consignee_summary: 'Alpine Steel GmbH, Munich',
      goods_count: '3',
      load_id: sampleLoadId,
      shipment_id: sampleShipmentId,
      metadata: JSON.stringify({ sender: 'Luka Koper', plate: 'LJ-123-AA' }),
    },
    validPdfBytes,
    '../../evil-path.pdf',
  );
  assert.equal(upload1Res.status, 201);
  const upload1Body = (await upload1Res.json()) as {
    document: Record<string, unknown> & {
      id: string;
      cmr_number: string;
      file_name: string;
      size_bytes: number;
      sha256: string;
      goods_count: number;
      download_url: string;
      metadata: Record<string, unknown>;
    };
  };
  const doc1 = upload1Body.document;
  assert.equal(doc1.cmr_number, 'OP0000001');
  assert.equal(doc1.file_name, 'evil-path.pdf');
  assert.equal(doc1.goods_count, 3);
  assert.equal(doc1.size_bytes, validPdfBytes.length);
  assert.equal(
    doc1.sha256,
    crypto.createHash('sha256').update(validPdfBytes).digest('hex'),
  );
  assert.deepEqual(doc1.metadata, { sender: 'Luka Koper', plate: 'LJ-123-AA' });
  assert.equal('file_path' in doc1, false, 'Internal disk path must not be exposed in API response');

  // Verify duplicate cmr_number within same company returns 409 and writes no extra file
  const dupRes = await uploadPdf(
    dispToken,
    { cmr_number: 'OP0000001', operator_name: 'Janez Novak' },
    validPdfBytes,
    'dup.pdf',
  );
  assert.equal(dupRes.status, 409);
  const dupBody = (await dupRes.json()) as { error: string };
  assert.equal(dupBody.error, 'CMR number already exists in archive');
  assert.equal((await listDiskFilesForCompany(companyA)).length, 1);

  // 2. Upload second CMR as logistA
  const upload2Res = await uploadPdf(
    logistToken,
    {
      cmr_number: 'OP0000002',
      operator_name: 'Maja Horvat',
      cargo_type: 'frigo',
      consignee_summary: 'Fresh Foods d.o.o., Ljubljana',
      goods_count: '1',
    },
    secondPdfBytes,
    'OP0000002.pdf',
  );
  assert.equal(upload2Res.status, 201);
  const upload2Body = (await upload2Res.json()) as { document: { id: string; cmr_number: string } };
  const doc2 = upload2Body.document;

  // 3. List newest first + query filters
  const listAllRes = await fetch(`${baseUrl}/api/v1/cmr/documents`, {
    headers: { Authorization: `Bearer ${viewerToken}` },
  });
  assert.equal(listAllRes.status, 200);
  const listAllBody = (await listAllRes.json()) as {
    documents: Array<{ id: string; cmr_number: string }>;
  };
  assert.deepEqual(
    listAllBody.documents.map((d) => d.cmr_number),
    ['OP0000002', 'OP0000001'],
  );

  const filterQRes = await fetch(`${baseUrl}/api/v1/cmr/documents?q=Alpine`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(filterQRes.status, 200);
  const filterQBody = (await filterQRes.json()) as { documents: Array<{ id: string }> };
  assert.deepEqual(filterQBody.documents.map((d) => d.id), [doc1.id]);

  const filterSearchAliasRes = await fetch(`${baseUrl}/api/v1/cmr/documents?search=Alpine`, {
    headers: { Authorization: `Bearer ${driverToken}` },
  });
  assert.equal(filterSearchAliasRes.status, 200);
  const filterSearchAliasBody = (await filterSearchAliasRes.json()) as {
    documents: Array<{ id: string }>;
  };
  assert.deepEqual(filterSearchAliasBody.documents.map((d) => d.id), [doc1.id]);

  const filterCargoRes = await fetch(
    `${baseUrl}/api/v1/cmr/documents?cargo_type=frigo&q=Maja`,
    { headers: { Authorization: `Bearer ${dispToken}` } },
  );
  assert.equal(filterCargoRes.status, 200);
  const filterCargoBody = (await filterCargoRes.json()) as { documents: Array<{ id: string }> };
  assert.deepEqual(filterCargoBody.documents.map((d) => d.id), [doc2.id]);

  const filterIdsRes = await fetch(
    `${baseUrl}/api/v1/cmr/documents?load_id=${sampleLoadId}&shipment_id=${sampleShipmentId}`,
    { headers: { Authorization: `Bearer ${dispToken}` } },
  );
  assert.equal(filterIdsRes.status, 200);
  const filterIdsBody = (await filterIdsRes.json()) as { documents: Array<{ id: string }> };
  assert.deepEqual(filterIdsBody.documents.map((d) => d.id), [doc1.id]);

  // 4. Authenticated download returns 200 application/pdf with exact %PDF- bytes
  for (const tok of [dispToken, viewerToken, driverToken]) {
    const dlRes = await fetch(`${baseUrl}${doc1.download_url}`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('content-type'), 'application/pdf');
    assert.match(dlRes.headers.get('content-disposition') ?? '', /^attachment;/);
    const bytes = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.equal(Buffer.compare(bytes, validPdfBytes), 0);
  }

  // 5. Static /uploads/private-cmr/... is strictly blocked (403) even for direct file path & path variants
  const { rows: [storedRow] } = await db.query<{ file_path: string }>(
    'SELECT file_path FROM cmr_documents WHERE id = $1',
    [doc1.id],
  );
  assert.ok(storedRow?.file_path);
  assert.match(storedRow.file_path, new RegExp(`^uploads/private-cmr/${companyA}/[0-9a-f-]+\\.pdf$`));

  const staticPaths = [
    `/${storedRow.file_path}`,
    `/uploads/./private-cmr/${companyA}/${path.basename(storedRow.file_path)}`,
    `/uploads/private-cmr%2F${companyA}%2F${path.basename(storedRow.file_path)}`,
  ];
  for (const staticPath of staticPaths) {
    const anonStaticRes = await fetch(`${baseUrl}${staticPath}`);
    assert.equal(anonStaticRes.status, 403, `Anonymous ${staticPath} must return 403`);
    const authStaticRes = await fetch(`${baseUrl}${staticPath}`, {
      headers: { Authorization: `Bearer ${dispToken}` },
    });
    assert.equal(authStaticRes.status, 403, `Authenticated ${staticPath} must return 403`);
  }

  // 6. Cross-tenant isolation: Tenant B receives empty list and 404 on download/delete of Tenant A's CMR
  const tenantBListRes = await fetch(`${baseUrl}/api/v1/cmr/documents?q=OP0000001`, {
    headers: { Authorization: `Bearer ${adminBToken}` },
  });
  assert.equal(tenantBListRes.status, 200);
  const tenantBListBody = (await tenantBListRes.json()) as { documents: unknown[] };
  assert.equal(tenantBListBody.documents.length, 0);

  const tenantBDlRes = await fetch(`${baseUrl}/api/v1/cmr/documents/${doc1.id}/download`, {
    headers: { Authorization: `Bearer ${adminBToken}` },
  });
  assert.equal(tenantBDlRes.status, 404);

  const tenantBDelRes = await fetch(`${baseUrl}/api/v1/cmr/documents/${doc1.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminBToken}` },
  });
  assert.equal(tenantBDelRes.status, 404);

  // Tenant B can archive the same cmr_number independently in its own namespace
  const tenantBUploadRes = await uploadPdf(
    adminBToken,
    { cmr_number: 'OP0000001', operator_name: 'Tenant B Operator' },
    validPdfBytes,
    'tenant-b.pdf',
  );
  assert.equal(tenantBUploadRes.status, 201);

  // 7. Role gating: viewer and driver get 403 on upload, delete, and numbers/next
  for (const restrictedToken of [viewerToken, driverToken]) {
    const postRes = await uploadPdf(
      restrictedToken,
      { cmr_number: 'BLOCKED-001' },
      validPdfBytes,
      'blocked.pdf',
    );
    assert.equal(postRes.status, 403);

    const delRes = await fetch(`${baseUrl}/api/v1/cmr/documents/${doc1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${restrictedToken}` },
    });
    assert.equal(delRes.status, 403);

    const seqRes = await fetch(`${baseUrl}/api/v1/cmr/numbers/next`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${restrictedToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(seqRes.status, 403);
  }

  // Allowed business roles (finance, carrier, shipper, admin) can manage CMRs / delete
  const finSeqRes = await fetch(`${baseUrl}/api/v1/cmr/numbers/next`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenFor(financeA, 'finance', companyA)}` },
  });
  assert.equal(finSeqRes.status, 200);
  const finSeqBody = (await finSeqRes.json()) as { allocated_seq: number; next_seq: number };
  assert.equal(finSeqBody.allocated_seq, 1);
  assert.equal(finSeqBody.next_seq, 2);

  // 8. Delete removes row and disk file
  const delOkRes = await fetch(`${baseUrl}/api/v1/cmr/documents/${doc2.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenFor(carrierA, 'carrier', companyA)}` },
  });
  assert.equal(delOkRes.status, 204);

  const afterDelDlRes = await fetch(`${baseUrl}/api/v1/cmr/documents/${doc2.id}/download`, {
    headers: { Authorization: `Bearer ${tokenFor(shipperA, 'shipper', companyA)}` },
  });
  assert.equal(afterDelDlRes.status, 404);
  assert.equal((await listDiskFilesForCompany(companyA)).length, 1);
});

test('concurrent POST /api/v1/cmr/numbers/next calls produce strictly unique monotonic sequences per tenant', async () => {
  const adminAToken = tokenFor(adminA, 'admin', companyA);
  const adminBToken = tokenFor(adminB, 'admin', companyB);

  // companyA already allocated seq 1 in the previous test, so 10 concurrent calls must yield 2..11
  const concurrentA = await Promise.all(
    Array.from({ length: 10 }, () =>
      fetch(`${baseUrl}/api/v1/cmr/numbers/next`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminAToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }).then(async (res) => {
        assert.equal(res.status, 200);
        return (await res.json()) as {
          allocated_seq: number;
          current_seq: number;
          next_seq: number;
        };
      }),
    ),
  );

  const seqsA = concurrentA.map((item) => item.allocated_seq).sort((a, b) => a - b);
  assert.equal(new Set(seqsA).size, 10);
  assert.deepEqual(seqsA, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  for (const item of concurrentA) {
    assert.equal(item.current_seq, item.allocated_seq);
    assert.equal(item.next_seq, item.allocated_seq + 1);
  }

  // Tenant B starts independently from 1 (or respects min_seq under concurrency)
  const concurrentB = await Promise.all(
    Array.from({ length: 5 }, () =>
      fetch(`${baseUrl}/api/v1/cmr/numbers/next`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminBToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ min_seq: 50 }),
      }).then(async (res) => {
        assert.equal(res.status, 200);
        return (await res.json()) as {
          allocated_seq: number;
          current_seq: number;
          next_seq: number;
        };
      }),
    ),
  );

  const seqsB = concurrentB.map((item) => item.allocated_seq).sort((a, b) => a - b);
  assert.equal(new Set(seqsB).size, 5);
  assert.deepEqual(seqsB, [50, 51, 52, 53, 54]);
});
