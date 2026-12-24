import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import { db } from '../../core/db';
import type { RequestContext } from '../../core/auth/request-context';
import { workflowsService } from './workflows.service';
import { workflowProgramService } from './workflows.program.service';
import { workflowProgramRepository } from './workflows.program.repository';
import { programSnapshotsService } from '../projects/program-snapshots.service';
import type { WorkflowGraphV1 } from './workflows.types';

after(async () => { mock.restoreAll(); await db.end(); });

function context(company: string, user: string): RequestContext {
  return { companyId: company, workspaceId: company, user: { id: user, role: 'admin', company_id: company, is_verified: true },
    roles: ['admin'], requestId: randomUUID(), deploymentMode: 'cloud', deploymentCapabilities: {
      mode: 'cloud', allowsLocalAiProxy: false, allowsSelfSignup: true, allowsExplicitFallbacks: true,
      requiresTrustedPublicEdges: true, allowsCatalogImport: false,
    } };
}
test('real PostgreSQL program workflow lifecycle: isolation, pause, immutable inputs, rollback and idempotent finalization', async () => {
  assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test');
  for (const migration of ['095_program_execution_snapshots.sql', '096_workflow_program_executions.sql']) {
    const sql = readFileSync(path.join(__dirname, '../../../../..', 'database/migrations', migration), 'utf8');
    await db.query(sql); await db.query(sql);
  }
  const company = randomUUID(), foreign = randomUUID(), user = randomUUID(), colleague = randomUUID(), foreignUser = randomUUID();
  const program = randomUUID();
  try {
    await db.query('INSERT INTO companies(id,name) VALUES ($1,$2),($3,$4)', [company, 'automation-test', foreign, 'automation-foreign']);
    for (const [who, tenant] of [[user, company], [colleague, company], [foreignUser, foreign]]) {
      await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role) VALUES ($1,$2,$3,'no-login','Synthetic','Automation','admin')", [who, tenant, `${who}@example.invalid`]);
    }
    await db.query("INSERT INTO programs(id,company_id,name) VALUES ($1,$2,'Generic data program')", [program, company]);
    const ctx = context(company, user), other = context(company, colleague), outsider = context(foreign, foreignUser);
    const graph: WorkflowGraphV1 = { version: 1, nodes: [{ id: 'manual', kind: 'trigger.manual', config: {} },
      { id: 'program', kind: 'action.program.run', config: { program_id: program } }], edges: [{ from: 'manual', to: 'program' }] };
    const definition = { version: 2, meta: { title: 'Generic' }, blocks: [{ id: 'data', kind: 'file-input', label: 'Data', accept: ['xlsx'], multiple: false, headerAutoDetect: false }] };
    const state = { inputs: { data: [{ VIN: 'SYNTHETIC', weight: 1000 }] }, vars: {}, records: [], pluginOutputs: {} };
    const source = await programSnapshotsService.save(company, user, program, { requestKey: randomUUID(), label: 'Inputs', status: 'draft', definition, state, results: { outputOf: {}, vars: {} } });
    const workflow = await workflowsService.create(ctx, { name: 'Manual data processing', graph });
    await workflowsService.publish(ctx, workflow.id);
    await assert.rejects(workflowsService.create(ctx, { name: 'bad', graph: { ...graph, nodes: [{ id: 'manual', kind: 'trigger.dispatch', config: {} }, graph.nodes[1]] } }), { status: 400 });
    await assert.rejects(workflowsService.create(outsider, { name: 'foreign', graph }), { status: 404 });
    const request = { idempotency_key: randomUUID(), input_snapshot_id: source.id };
    await assert.rejects(workflowProgramService.start(other, workflow.id, request), { status: 404 });
    await assert.rejects(workflowProgramService.start(outsider, workflow.id, request), { status: 404 });
    const [started, concurrentStart] = await Promise.all([
      workflowProgramService.start(ctx, workflow.id, request), workflowProgramService.start(ctx, workflow.id, request),
    ]);
    assert.equal(concurrentStart.run.id, started.run.id);
    assert.equal(started.run.status, 'running');
    assert.deepEqual(started.execution.state, state);
    assert.equal((await workflowProgramService.start(ctx, workflow.id, request)).run.id, started.run.id);
    const alternate = await programSnapshotsService.save(company, user, program, { requestKey: randomUUID(), label: 'Alternate input', status: 'draft', definition, state, results: { outputOf: {}, vars: {} } });
    await assert.rejects(workflowProgramService.start(ctx, workflow.id, { ...request, input_snapshot_id: alternate.id }), { status: 409 });
    await assert.rejects(workflowProgramService.start(other, workflow.id, request), { status: 409 });
    await assert.rejects(workflowProgramService.get(other, workflow.id, started.run.id), { status: 404 });
    await assert.rejects(workflowsService.runDetail(other, workflow.id, started.run.id), { status: 404 });
    assert.deepEqual(await workflowsService.history(other, workflow.id), []);
    assert.equal((await workflowsService.list(ctx))[0].last_run_status, 'running');
    const colleagueView = (await workflowsService.list(other))[0];
    assert.equal(colleagueView.last_run_status, null);
    assert.equal(colleagueView.last_run_at, null);
    await workflowsService.pause(ctx, workflow.id);
    assert.equal((await workflowProgramService.start(ctx, workflow.id, request)).run.id, started.run.id);
    await assert.rejects(workflowProgramService.start(ctx, workflow.id, { ...request, idempotency_key: randomUUID() }), { status: 400 });
    await assert.rejects(workflowProgramService.complete(other, workflow.id, started.run.id, { error: 'forged' }), { status: 404 });
    await assert.rejects(workflowProgramService.complete(ctx, workflow.id, started.run.id, { results: {} }), { status: 400 });
    // A persistence failure after snapshot insertion must roll back snapshot AND run completion.
    const actualResult = workflowProgramRepository.result;
    const broken = mock.method(workflowProgramRepository, 'result', async (...args: Parameters<typeof actualResult>) => {
      await actualResult(...args); throw new Error('Synthetic storage failure');
    });
    const results = { outputOf: { data: [{ VIN: 'SYNTHETIC', weight: 1000 }] }, vars: {} };
    await assert.rejects(workflowProgramService.complete(ctx, workflow.id, started.run.id, { results }), /Synthetic storage failure/);
    broken.mock.restore();
    assert.equal((await workflowProgramService.get(ctx, workflow.id, started.run.id)).run.status, 'running');
    assert.equal((await db.query('SELECT id FROM program_execution_snapshots WHERE request_key=$1', [started.run.id])).rowCount, 0);
    const [completed, concurrentComplete] = await Promise.all([
      workflowProgramService.complete(ctx, workflow.id, started.run.id, { results }),
      workflowProgramService.complete(ctx, workflow.id, started.run.id, { results }),
    ]);
    assert.equal(concurrentComplete.execution.result_snapshot_id, completed.execution.result_snapshot_id);
    assert.equal(completed.run.status, 'succeeded');
    assert.ok(completed.execution.result_snapshot_id);
    const replay = await workflowProgramService.complete(ctx, workflow.id, started.run.id, { error: 'must not overwrite' });
    assert.equal(replay.run.status, 'succeeded');
    assert.equal(replay.execution.result_snapshot_id, completed.execution.result_snapshot_id);
    const recovered = await workflowProgramService.start(ctx, workflow.id, request);
    assert.equal(recovered.execution.result_snapshot_id, completed.execution.result_snapshot_id);
    assert.equal((await workflowsService.history(ctx, workflow.id)).length, 1);
    const saved = await programSnapshotsService.get(company, user, program, completed.execution.result_snapshot_id!);
    assert.deepEqual(saved.definition, definition); assert.deepEqual(saved.state, state); assert.deepEqual(saved.results, results);
    assert.equal((await workflowsService.runDetail(ctx, workflow.id, started.run.id)).steps.length, 1);
    await workflowsService.publish(ctx, workflow.id);
    const failed = await workflowProgramService.start(ctx, workflow.id, { ...request, idempotency_key: randomUUID() });
    await workflowProgramService.complete(ctx, workflow.id, failed.run.id, { error: 'Missing required input' });
    const retry = await workflowProgramService.start(ctx, workflow.id, { ...request, idempotency_key: randomUUID() });
    assert.notEqual(failed.run.id, retry.run.id);
    await db.query('UPDATE programs SET archived_at=NOW() WHERE id=$1', [program]);
    await assert.rejects(workflowProgramService.complete(ctx, workflow.id, retry.run.id, { results }), { status: 404 });
    await db.query('UPDATE programs SET archived_at=NULL WHERE id=$1', [program]);
    await programSnapshotsService.remove(company, user, program, source.id);
    await assert.rejects(workflowProgramService.get(ctx, workflow.id, retry.run.id), { status: 404 });
    const notification: WorkflowGraphV1 = { ...graph, nodes: [graph.nodes[0],
      { id: 'program', kind: 'action.notification.create', config: { title: 'Notify', target: 'self' } }] };
    await workflowsService.update(ctx, workflow.id, { name: 'Notify after editing', graph: notification });
    await workflowsService.publish(ctx, workflow.id);
    await assert.rejects(workflowsService.manualRun(other, workflow.id, request), { status: 409 });
    await assert.rejects(workflowsService.manualRun(ctx, workflow.id, request), { status: 409 });
  } finally {
    mock.restoreAll();
    await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[company, foreign]]);
  }
});
