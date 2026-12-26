// Run with the isolated web server described in docs/workspace-pilot.md.
// Real login, API, PostgreSQL, evaluator and XLSX. Only AI output is deterministic.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { execFileSync, spawn } from 'node:child_process';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { chromium, expect } = require('@playwright/test');
const xlsx = require('xlsx');
const express = require('express');
const config = require('dotenv').parse(readFileSync(new URL('../.env.test.local', import.meta.url)));
const url = new URL(config.DATABASE_URL);
assert.equal(url.pathname, '/vectra_test');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
assert.equal(config.NODE_ENV, 'test');
Object.assign(process.env, config);
const { db } = require('./dist/core/db');
const { workspacesService } = require('./dist/domains/workspaces/workspaces.service');
const { aiService } = require('./dist/domains/ai/ai.service');
const web = 'http://127.0.0.1:3012';
const api = 'http://127.0.0.1:8086';
const ollama = 'http://127.0.0.1:11434';
const password = randomBytes(24).toString('hex');
const owner = randomUUID(), colleague = randomUUID(), outsider = randomUUID();
const company = randomUUID(), foreign = randomUUID();
const email = id => id + '@workspace-pilot.invalid';
const insert = blocks => JSON.stringify({ version: 1, operations: blocks.map((block, index) => ({ op: 'insert', index, block })) });
const pageProposal = JSON.stringify({
  version: 1,
  reply: 'Proposed Vehicle handover heading and unconfigured mini program space for your review.',
  limitations: [],
  operations: [
    { op: 'insert', index: 0, block: { id: 'handover', kind: 'heading', span: 'full', level: 2, text: 'Vehicle handover' } },
    { op: 'insert', index: 1, block: { id: 'space', kind: 'mini-program', span: 'full', programId: null } },
  ],
});
const input = id => ({ id, kind: 'file-input', label: id, accept: ['xlsx'], multiple: false, headerAutoDetect: false });
const source = blockId => ({ blockId });
const metrics = [{ op: 'count', into: 'Vehicles' }, { op: 'sum', column: 'Weight', into: 'Weight' }];
const programProposal = insert([
  input('Odstrelek'), input('Loadingplan'),
  { id: 'matched', kind: 'lookup', label: 'VIN', dataSource: source('Odstrelek'), lookupSource: source('Loadingplan'),
    leftKey: 'VIN', rightKey: 'Vehicle', normalization: 'trim', columns: [{ from: 'Weight', into: 'Weight' }],
    duplicates: 'error', unmatched: 'error', statusColumn: 'Match' },
  ...['wagons', 'total'].map(id => ({ id, kind: 'data-process', label: id, dataSource: source('matched'),
    operation: { op: 'aggregate', groupBy: id === 'total' ? [] : ['Wagon'], metrics } })),
  { id: 'summary', kind: 'table', columns: [], emptyText: 'Upload both files', dataSource: source('total') },
  { id: 'report', kind: 'workbook', label: 'Download manifest', fileName: 'manifest', sheets: [{
    name: 'Wagons', source: source('wagons'), columns: ['Wagon', 'Vehicles', 'Weight'].map(key => ({ key, label: key })), totals: ['Weight'],
  }] },
]);
function spreadsheet(name) {
  return { name: name + '.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: readFileSync(new URL('./fixtures/workspace-pilot/' + name + '.xlsx', import.meta.url)) };
}

async function setup() {
  await db.query("INSERT INTO companies(id,name) VALUES ($1,'Pilot test'),($2,'Pilot other')", [company, foreign]);
  const hash = await require('bcrypt').hash(password, 4);
  for (const id of [owner, colleague, outsider]) {
    await db.query("INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified) VALUES ($1,$2,$3,$4,'Pilot','Tester','admin',true)",
      [id, id === outsider ? foreign : company, email(id), hash]);
  }
  const workspace = await workspacesService.createDefaultWorkspace(company, 'Pilot test', owner);
  await workspacesService.createDefaultWorkspace(foreign, 'Pilot other', outsider);
  return '/w/' + workspace.slug;
}
function startApi() {
  const app = express();
  app.use(require('cors')({ origin: web }));
  app.use(express.json({ limit: '12mb' }));
  app.use('/api/auth', require('./dist/routes/authRoutes').default);
  for (const domain of ['workspaces', 'projects', 'ai', 'workflows', 'folders']) {
    app.use('/api/v1/' + domain, require('./dist/domains/' + domain + '/' + domain + '.routes').default);
  }
  app.use(require('./dist/core/errors/errorHandler').errorHandler);
  return app.listen(8086, '127.0.0.1');
}
async function startWebServer() {
  const proc = spawn(
    process.execPath,
    ['../../node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3012'],
    { cwd: new URL('../apps/workspaces', import.meta.url), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  proc.stdout.on('data', chunk => { output += chunk.toString(); });
  proc.stderr.on('data', chunk => { output += chunk.toString(); });
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error('Web server exited: ' + output.slice(-400));
    try {
      const r = await fetch(web + '/auth', { signal: AbortSignal.timeout(1500) });
      if (r.ok) return proc;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 300));
  }
  proc.kill('SIGKILL');
  throw new Error('Timed out starting Next server: ' + output.slice(-400));
}
async function newPage(width, height) {
  const tab = await browser.newPage({ viewport: { width, height } });
  tab.setDefaultTimeout(15000);
  await tab.route('**/*', route => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith('http://localhost:8080/')) {
      return route.continue({ url: reqUrl.replace('http://localhost:8080', api) });
    }
    const url = new URL(reqUrl);
    if (url.origin === ollama && process.argv.includes('--local-ai')) return route.continue();
    return [web, api, 'null'].includes(url.origin) ? route.continue() : route.abort();
  });
  return tab;
}
async function fixtureAI(tab) {
  const controlled = { provider: 'gemini', model: 'controlled-test-only' };
  await tab.route('**/api/v1/ai/config', route => route.fulfill({ json: { ...controlled, hasApiKey: true } }));
  await tab.route('**/api/v1/ai/complete', route => {
    const request = route.request().postDataJSON();
    if (request.system?.includes('short conversational response')) {
      return route.fulfill({ json: { ...controlled, text: JSON.stringify({ reply: 'Build the loading report.', action: 'build',
        plan: { summary: 'Loading control', steps: ['Import', 'Join VIN', 'Export'], limitations: [] } }) } });
    }
    return route.fulfill({ json: { ...controlled, text: request.prompt.includes('Loadingplan') ? programProposal : pageProposal } });
  });
}
function restoreCheck(pageId, runId) {
  // Only restore into a fresh database in the labelled validation container.
  const target = 'pilot_' + randomUUID().replaceAll('-', '');
  const container = 'vectra_validation_postgres';
  const docker = (args, input) => execFileSync('docker', args, { input, maxBuffer: 128 * 1024 * 1024 });
  assert.equal(docker(['inspect', container, '--format', '{{index .Config.Labels "com.vectra.purpose"}}']).toString().trim(), 'automated-validation');
  const run = (binary, args, input) => docker(['exec', '-i', container, binary, '-U', 'vectra_test', ...args], input);
  const backup = run('pg_dump', ['-Fc', 'vectra_test']);
  run('createdb', [target]);
  try {
    run('pg_restore', ['--exit-on-error', '-d', target], backup);
    const sql = `SELECT p.config->'blocks'->0->>'text', s.results->'outputOf'->'total'->0->>'Weight'
      FROM project_pages p JOIN workflow_program_executions e ON e.tenant_id=p.company_id
      JOIN program_execution_snapshots s ON s.id=e.result_snapshot_id
      WHERE p.id='${pageId}' AND e.run_id='${runId}' AND p.company_id='${company}'
      AND p.config->'blocks'->1->>'programId'=e.program_id::text`;
    assert.equal(run('psql', ['-d', target, '-Atc', sql]).toString().trim(), 'Edited handover|3700');
    console.log('PASS isolated PostgreSQL backup and restore, linked page and final result');
  } finally { run('dropdb', [target]); }
}
async function request(path, token, body, method = body ? 'POST' : 'GET', expected) {
  const res = await fetch(api + '/api/' + path, { method, headers: {
    'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
  }, body: JSON.stringify(body) });
  if (expected) { assert.ok(expected.includes(res.status), path + ' returned ' + res.status); return; }
  assert.ok(res.ok, path + ' returned ' + res.status);
  return res.json();
}
async function login(page, target) {
  await page.goto(web + '/auth?next=' + encodeURIComponent(target));
  await page.locator('#login-email').fill(email(owner));
  await page.locator('#login-password').fill(password);
  const response = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.locator('#login-submit').click();
  const { token } = await (await response).json();
  assert.ok(token);
  await page.waitForURL(web + target, { timeout: 60000 });
  return token;
}
let browser, server, webProc, page;
try {
  const base = await setup();
  server = startApi();
  await once(server, 'listening');
  if (process.argv.includes('--start-server')) webProc = await startWebServer();
  browser = await chromium.launch();
  page = await newPage(1440, 900);
  await fixtureAI(page);
  const token = await login(page, base + '/projects');
  const button = name => page.getByRole('button', { name, exact: true });
  const posted = suffix => page.waitForResponse(r => r.url().endsWith(suffix) && r.request().method() === 'POST');
  await button('New Project').click();
  await page.getByPlaceholder('e.g. Weekly customs imports').fill('Synthetic loading');
  const projectResponse = posted('/v1/projects');
  await button('Create project').click();
  const { project } = await (await projectResponse).json();
  const projectPath = base + '/projects/' + project.id;
  await page.locator('a[href="' + projectPath + '"]').last().click();
  const pageResponse = posted('/projects/' + project.id + '/pages');
  await button('New page with Vectra AI').click();
  const { page: doc } = await (await pageResponse).json();
  const pagePath = projectPath + '/pages/' + doc.id;
  const pageApi = 'v1/projects/pages/' + doc.id;
  await page.waitForURL(web + pagePath + '?ai=1');
  await page.locator('textarea:visible').first().fill('Create a heading Vehicle handover and a mini program space.');
  const savedPage = async () => (await request(pageApi, token)).page;
  await button('Generate proposal').click();
  await button('Reject all changes').click();
  assert.equal((await savedPage()).config.blocks.length, 0);
  await page.locator('textarea:visible').first().fill('Generate the Vehicle handover heading and mini program space again.');
  await button('Send follow-up').click();
  await button('Apply all changes').click();
  const heading = page.getByRole('textbox', { name: 'Heading 2' });
  await expect(heading).toHaveText('Vehicle handover');
  await button('Undo block changes').click();
  await expect(heading).toHaveCount(0);
  await button('Redo block changes').click();
  await expect(heading).toHaveText('Vehicle handover');
  await expect.poll(async () => (await savedPage()).config.blocks.length).toBe(2);
  const interrupt = route => route.request().method() === 'PATCH' ? route.abort() : route.fallback();
  await page.route('**/api/' + pageApi, interrupt);
  await heading.fill('Edited handover');
  await heading.press('Control+s');
  await button('Retry save').waitFor();
  await page.reload();
  await expect(heading).toHaveText('Edited handover');
  await page.getByText(/Recovered unsaved changes in this tab/).waitFor();
  assert.equal((await savedPage()).config.blocks[0].text, 'Vehicle handover');
  await page.unroute('**/api/' + pageApi, interrupt);
  await button('Save now').click();
  await expect.poll(async () => (await savedPage()).config.blocks[0].text).toBe('Edited handover');
  console.log('PASS page proposal, rejection, save failure, reload and explicit recovery');
  await page.goto(web + projectPath);
  await button('New program').click();
  await page.getByLabel('Program name', { exact: true }).fill('VIN control');
  const brief = 'Build a program joining Odstrelek and Loadingplan by VIN, aggregating weight per wagon and exporting Excel.';
  await page.locator('textarea:visible').first().fill(brief);
  const created = posted('/projects/programs');
  await button('Create and open builder').click();
  const { program } = await (await created).json();
  assert.equal(program.project_id, project.id);
  const editor = base + '/programs/' + program.id;
  await page.waitForURL(web + editor);
  await expect(page.locator('#program-ai-message')).toHaveValue(brief);
  await button('Send').click();
  await button('Use this draft').click();
  const programApi = 'v1/projects/programs/' + program.id;
  const saved = page.waitForResponse(r => r.url().endsWith(programApi) && r.request().method() === 'PATCH');
  await button('Save draft').click();
  assert.ok((await saved).ok());
  await page.goto(web + editor + '/run');
  const files = page.locator('input[type=file]');
  await files.nth(0).setInputFiles(spreadsheet('Odstrelek'));
  await files.nth(1).setInputFiles(spreadsheet('Loadingplan'));
  await page.getByText('3700', { exact: true }).first().waitFor();
  const download = page.waitForEvent('download');
  await page.getByText('Download manifest', { exact: true }).first().click();
  const book = xlsx.read(readFileSync(await (await download).path()));
  const rows = xlsx.utils.sheet_to_json(book.Sheets.Wagons);
  assert.deepEqual(rows.map(row => row.Weight), [2500, 1200, 3700]);
  await page.getByText('Execution history', { exact: true }).click();
  await page.getByLabel('Execution name').fill('Test loading inputs');
  const snapshotResponse = posted('/snapshots');
  await button('Save execution draft').click();
  const { snapshot } = await (await snapshotResponse).json();
  assert.ok(snapshot.id);
  console.log('PASS project program, AI intent and review, two Excel files, exported totals, saved inputs');
  await page.goto(web + pagePath);
  await expect(heading).toHaveText('Edited handover');
  await page.getByRole('region', { name: 'Mini program block' }).getByText('Edit block').click();
  await page.getByLabel('Program', { exact: true }).selectOption(program.id);
  await expect.poll(async () => (await savedPage()).config.blocks[1].programId).toBe(program.id);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Open full player' })).toHaveAttribute('href', editor + '/run');
  console.log('PASS saved page and program link survive reopening');

  await page.getByRole('link', { name: 'Open full player' }).click();
  await page.getByRole('link', { name: 'Automations', exact: true }).click();
  await page.locator('a[href="' + base + '/automations/builder"]').first().click();
  await page.getByPlaceholder('Name your automation...').fill('Calculate loading');
  await page.getByText('Zaženi mini program', { exact: true }).first().click();
  await page.locator('select:visible').last().selectOption(program.id);
  const published = posted('/publish');
  await button('Publish').click();
  const { workflow } = await (await published).json();
  const flow = 'v1/workflows/' + workflow.id;
  await page.getByRole('link', { name: 'Nazaj na avtomatizacije' }).click();
  const selectInput = async () => {
    await button('Zagon / zgodovina').click();
    await page.getByLabel('Vhodni posnetek').selectOption(snapshot.id);
  };
  await selectInput();
  const cutoff = async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const response = await route.fetch({ url: route.request().url().replace('http://localhost:8080', api) });
    assert.ok(response.ok());
    await route.abort();
  };
  await page.route('**/program/complete', cutoff);
  await button('Zaženi').click();
  await page.getByText(/Izvedbo lahko varno/).waitFor();
  await page.unroute('**/program/complete', cutoff);
  await page.reload();
  await selectInput();
  await button('Preveri in nadaljuj zagon').click();
  await page.getByText('Rezultat je shranjen').waitFor();
  const { runs } = await request(flow + '/runs', token);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, 'succeeded');
  const detailPath = flow + '/runs/' + runs[0].id + '/program';
  const { execution } = await request(detailPath, token);
  const resultPath = programApi + '/snapshots/' + execution.result_snapshot_id;
  const { snapshot: result } = await request(resultPath, token);
  assert.deepEqual(result.results.outputOf.total, [{ Vehicles: 3, Weight: 3700 }]);
  await request(flow + '/pause', token, {});
  await page.reload();
  await selectInput();
  await expect(button('Zaženi')).toBeDisabled();
  await page.getByRole('button', { name: /· Uspešno/ }).click();
  await page.getByText('Rezultat je shranjen').waitFor();
  console.log('PASS lost completion response, one persisted run, pause and history');

  for (const id of [colleague, outsider]) {
    const { token: other } = await request('auth/login', null, { email: email(id), password });
    for (const path of [resultPath, detailPath, programApi + '/snapshots/' + snapshot.id]) {
      await request(path, other, undefined, 'GET', [403, 404]);
    }
    if (id === outsider) {
      for (const path of [pageApi, programApi, flow]) await request(path, other, undefined, 'GET', [403, 404]);
    }
  }
  await page.context().clearCookies();
  await page.close();
  page = await newPage(390, 844);
  await login(page, pagePath);
  await expect(page.getByRole('textbox', { name: 'Heading 2' })).toHaveText('Edited handover');
  await expect(page.getByRole('link', { name: 'Open full player' })).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log('PASS second user and tenant isolation, fresh mobile login and reopen');
  if (process.argv.includes('--restore')) restoreCheck(doc.id, runs[0].id);
  if (process.argv.includes('--local-ai')) {
    const modelArg = process.argv.find(a => a.startsWith('--local-model='));
    const model = modelArg ? modelArg.slice('--local-model='.length) : 'qwen3:4b';
    const warmup = await fetch(ollama + '/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, stream: false, keep_alive: '3m' }), signal: AbortSignal.timeout(90000) });
    assert.ok(warmup.ok, 'Local test model must already be installed');
    await warmup.json();
    await aiService.saveConfig(company, { provider: 'local', localEndpoint: ollama, localModel: model }, owner);
    const { page: live } = await request('v1/projects/' + project.id + '/pages', token, { title: 'Loading checklist' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(web + projectPath + '/pages/' + live.id + '?ai=1');
    await page.locator('textarea:visible').first().fill('Write a short level 2 heading for a vehicle loading checklist. Only one heading block.');
    const generation = page.waitForResponse(r => r.url() === ollama + '/v1/chat/completions' && r.request().method() === 'POST', { timeout: 65000 });
    await button('Generate proposal').click();
    assert.ok((await generation).ok());
    await button('Apply all changes').click();
    const liveApi = 'v1/projects/pages/' + live.id;
    await expect.poll(async () => (await request(liveApi, token)).page.config.blocks.length).toBe(1);
    const [block] = (await request(liveApi, token)).page.config.blocks;
    assert.equal(block.kind, 'heading');
    assert.ok(block.text.trim());
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Heading 2' })).toHaveText(block.text);
    console.log('PASS real Ollama ' + model + ' page proposal, save and reopen');
  }
} catch (error) {
  if (page) console.log((await page.locator('body').innerText()).slice(-1400));
  console.error(error.message.slice(0, 500));
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (webProc) webProc.kill('SIGTERM');
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  try {
    await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[owner, colleague, outsider]]);
    await db.query('DELETE FROM companies WHERE id=ANY($1::uuid[])', [[company, foreign]]);
  } finally { await db.end(); }
}
