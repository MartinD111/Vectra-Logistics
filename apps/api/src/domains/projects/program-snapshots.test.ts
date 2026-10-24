import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { db } from '../../core/db';
import { programSnapshotsService, SaveSnapshotSchema } from './program-snapshots.service';
import { programSnapshotsRepository } from './program-snapshots.repository';

after(async () => { mock.restoreAll(); await db.end(); });
const body = () => ({ requestKey: randomUUID(), label: 'Synthetic train', status: 'final',
  definition: { version: 2, meta: { title: 'Synthetic' }, blocks: [{ id: 'input', kind: 'file-input', label: 'Upload', accept: ['xlsx'], multiple: false, headerAutoDetect: false }] },
  state: { inputs: { input: [{ VIN: 'TESTVIN-A', Weight: 1000 }] }, vars: { T1: true }, records: [], pluginOutputs: {} },
  results: { outputOf: { input: [{ VIN: 'TESTVIN-A', Weight: 1000 }] }, vars: { T1: true } },
});

test('snapshot validation rejects executable/prototype replay and malformed states', () => {
  assert.equal(SaveSnapshotSchema.safeParse(body()).success, true);
  assert.equal(SaveSnapshotSchema.safeParse({ ...body(), status: 'approved' }).success, false);
  assert.equal(SaveSnapshotSchema.safeParse({ ...body(), definition: { version: 2, meta: {}, blocks: [{ id: 'evil', kind: 'code', code: 'fetch(secret)' }] } }).success, false);
  assert.equal(SaveSnapshotSchema.safeParse({ ...body(), state: { ...body().state, vars: JSON.parse('{"__proto__":{"polluted":true}}') } }).success, false);
});

test('real PostgreSQL snapshot roundtrip, idempotent retry, tenant/user/program isolation and archive/delete gates', async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Isolated database required');
  const client = await db.connect();
  await client.query('BEGIN');
  const relay = mock.method(db, 'query', client.query.bind(client));
  try {
    const migration = readFileSync(path.join(__dirname, '../../../../..', 'database/migrations/095_program_execution_snapshots.sql'), 'utf8');
    await client.query(migration); await client.query(migration);
    const company = randomUUID(), otherCompany = randomUUID(), user = randomUUID(), otherUser = randomUUID(), foreignUser = randomUUID(), program = randomUUID(), otherProgram = randomUUID();
    await client.query('INSERT INTO companies (id,name) VALUES ($1,$2),($3,$4)', [company, 'snapshot-test', otherCompany, 'snapshot-foreign']);
    for (const [id, tenant] of [[user, company], [otherUser, company], [foreignUser, otherCompany]]) {
      await client.query("INSERT INTO users (id,company_id,email,password_hash,first_name,last_name,role) VALUES ($1,$2,$3,'not-a-login','Synthetic','Snapshot','admin')", [id, tenant, `${id}@example.invalid`]);
    }
    await client.query("INSERT INTO programs (id,company_id,name) VALUES ($1,$2,'Synthetic'),($3,$4,'Foreign')", [program, company, otherProgram, otherCompany]);
    const payload = body();
    const saved = await programSnapshotsService.save(company, user, program, payload);
    const repeat = await programSnapshotsService.save(company, user, program, { ...payload, label: 'retry must not overwrite' });
    assert.equal(saved.id, repeat.id); assert.equal(repeat.label, 'Synthetic train');
    const restored = await programSnapshotsService.get(company, user, program, saved.id);
    assert.deepEqual(restored.state, payload.state); assert.deepEqual(restored.definition, payload.definition); assert.deepEqual(restored.results, payload.results);
    assert.equal((await programSnapshotsService.list(company, user, program)).length, 1);
    for (const scope of [[otherCompany, foreignUser, program], [company, otherUser, program], [company, user, otherProgram]]) {
      await assert.rejects(programSnapshotsService.get(scope[0], scope[1], scope[2], saved.id), { status: 404 });
      assert.equal(await programSnapshotsRepository.remove(scope[0], scope[1], scope[2], saved.id), false);
    }
    await assert.rejects(programSnapshotsService.save(otherCompany, foreignUser, program, body()), { status: 404 });
    await client.query('UPDATE programs SET archived_at=NOW() WHERE id=$1', [program]);
    await assert.rejects(programSnapshotsService.get(company, user, program, saved.id), { status: 404 });
    await assert.rejects(programSnapshotsService.save(company, user, program, body()), { status: 404 });
    await client.query('UPDATE programs SET archived_at=NULL WHERE id=$1', [program]);
    await programSnapshotsService.remove(company, user, program, saved.id);
    await assert.rejects(programSnapshotsService.get(company, user, program, saved.id), { status: 404 });
    assert.equal((await programSnapshotsService.list(company, user, program)).length, 0);
    await assert.rejects(programSnapshotsService.save(company, user, program, payload), { status: 404 });
  } finally { relay.mock.restore(); await client.query('ROLLBACK'); client.release(); }
});
