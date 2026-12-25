#!/usr/bin/env node
/**
 * Isolated authenticated end-to-end Playwright test for Phase 104 SPOT Calculator,
 * Control Tower (map + tender monitoring + margin approval), and Project Archive UI.
 *
 * Uses:
 * - `.env.test.local` (enforces DATABASE_URL -> /vectra_test on loopback and NODE_ENV=test)
 * - Isolated loopback API server (default http://127.0.0.1:8087)
 * - Isolated Workspaces Next.js server (default http://127.0.0.1:3012)
 * - Real Chromium against real PostgreSQL vectra_test rows (no mocked API routes)
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const rootRequire = createRequire(import.meta.url);
const apiRequire = createRequire(new URL('../apps/api/package.json', import.meta.url));
function loadPlaywright() {
  for (const loader of [rootRequire, apiRequire]) {
    try { return loader('@playwright/test'); } catch { /* fallback */ }
  }
  const candidates = [
    ...(process.env.NODE_PATH ? process.env.NODE_PATH.split(path.delimiter) : []),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'npm/node_modules') : '',
    '/usr/local/lib/node_modules',
  ].filter(Boolean);
  for (const dir of candidates) {
    const pkg = path.join(dir, '@playwright/test');
    if (existsSync(pkg)) return rootRequire(pkg);
  }
  throw new Error('Could not locate @playwright/test');
}
const { chromium, expect } = loadPlaywright();
const express = apiRequire('express');

function parseArgs(argv) {
  const opts = { apiPort: 8087, webUrl: 'http://127.0.0.1:3012', startServer: false };
  for (const arg of argv) {
    if (arg === '--start-server') opts.startServer = true;
    else if (arg.startsWith('--api-port=')) opts.apiPort = Number(arg.slice('--api-port='.length));
    else if (arg.startsWith('--web-url=')) opts.webUrl = arg.slice('--web-url='.length).replace(/\/+$/, '');
    else throw new Error(`Unknown flag: ${arg}`);
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const envConfig = apiRequire('dotenv').parse(readFileSync(path.join(root, '.env.test.local'), 'utf8'));
const dbUrl = new URL(envConfig.DATABASE_URL);
assert.equal(dbUrl.pathname, '/vectra_test', 'DATABASE_URL must target /vectra_test');
assert.ok(['127.0.0.1', 'localhost'].includes(dbUrl.hostname), 'DATABASE_URL must be loopback');
assert.equal(envConfig.NODE_ENV, 'test', 'NODE_ENV must be test');
Object.assign(process.env, envConfig);

const { db } = apiRequire('./dist/core/db');
const { workspacesService } = apiRequire('./dist/domains/workspaces/workspaces.service');

const apiUrl = `http://127.0.0.1:${opts.apiPort}`;
const webOrigin = new URL(opts.webUrl).origin;
const apiOrigin = new URL(apiUrl).origin;
const webPort = Number(new URL(opts.webUrl).port || 3012);

const password = randomBytes(24).toString('hex');
const ownerId = randomUUID();
const outsiderId = randomUUID();
const companyId = randomUUID();
const foreignCompanyId = randomUUID();
const userEmail = id => `${id}@spot-e2e.invalid`;

async function apiJson(routePath, token, body, method = body ? 'POST' : 'GET', allowedStatuses) {
  const res = await fetch(`${apiUrl}/api/${routePath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (allowedStatuses) {
    assert.ok(allowedStatuses.includes(res.status), `${routePath} returned ${res.status}`);
    return { status: res.status };
  }
  assert.ok(res.ok, `${routePath} returned ${res.status}`);
  return res.json();
}

function startApi() {
  const app = express();
  app.use(apiRequire('cors')({ origin: webOrigin, credentials: true }));
  app.use(express.json({ limit: '4mb' }));
  app.use('/api/auth', apiRequire('./dist/routes/authRoutes').default);
  app.use('/api/v1', apiRequire('./dist/domains').default);
  app.use(apiRequire('./dist/core/errors/errorHandler').errorHandler);
  return app.listen(opts.apiPort, '127.0.0.1');
}

async function startWebServer() {
  const proc = spawn(
    process.execPath,
    ['../../node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(webPort)],
    { cwd: path.join(root, 'apps/workspaces'), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  proc.stdout.on('data', chunk => { output += chunk.toString(); });
  proc.stderr.on('data', chunk => { output += chunk.toString(); });
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`Workspaces server exited (${proc.exitCode}): ${output.slice(-600)}`);
    try {
      const r = await fetch(`${opts.webUrl}/auth`, { signal: AbortSignal.timeout(1_500) });
      if (r.ok) return proc;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 350));
  }
  proc.kill('SIGKILL');
  throw new Error(`Timed out starting Workspaces server: ${output.slice(-600)}`);
}

let server;
let webProc;
let browser;

try {
  await db.query(
    `INSERT INTO companies (id, name) VALUES ($1, 'SPOT E2E Primary'), ($2, 'SPOT E2E Foreign')`,
    [companyId, foreignCompanyId],
  );
  const hash = await apiRequire('bcrypt').hash(password, 4);
  for (const [id, comp] of [[ownerId, companyId], [outsiderId, foreignCompanyId]]) {
    await db.query(
      `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
       VALUES ($1, $2, $3, $4, 'SPOT', 'Tester', 'admin', true)`,
      [id, comp, userEmail(id), hash],
    );
  }
  const ws = await workspacesService.createDefaultWorkspace(companyId, 'SPOT E2E Primary', ownerId);
  await workspacesService.createDefaultWorkspace(foreignCompanyId, 'SPOT E2E Foreign', outsiderId);
  const base = `/w/${ws.slug}`;

  server = startApi();
  await once(server, 'listening');
  console.log(`PASS isolated API listening at ${apiUrl}`);

  if (opts.startServer) {
    webProc = await startWebServer();
    console.log(`PASS started isolated Workspaces at ${opts.webUrl}`);
  }

  const { token: ownerToken } = await apiJson('auth/login', null, { email: userEmail(ownerId), password });
  const { token: outsiderToken } = await apiJson('auth/login', null, { email: userEmail(outsiderId), password });

  // Create real project + project page with a SpotQuoteBlock in vectra_test.
  const { project } = await apiJson('v1/projects', ownerToken, { name: 'SPOT Corridor Operations' });
  const { page: spotPage } = await apiJson(`v1/projects/${project.id}/pages`, ownerToken, {
    title: 'Spot Rate Calculator',
    config: {
      version: 1,
      blocks: [
        { id: 'spot-1', kind: 'spot-quote', span: 'full', title: 'Corridor spot calculator', defaultMarginPct: 12 },
      ],
    },
  });

  // Seed Loads collection + pending_review load LD-SPOT-1 in vectra_test.
  const { rows: [loadsColl] } = await db.query(
    `INSERT INTO data_collections (company_id, name, schema, created_by)
     VALUES ($1, 'Loads', '[]'::jsonb, $2) RETURNING id`,
    [companyId, ownerId],
  );
  const { rows: [loadRow] } = await db.query(
    `INSERT INTO collection_records (company_id, collection_id, props, created_by)
     VALUES ($1, $2, $3::jsonb, $4) RETURNING id`,
    [
      companyId,
      loadsColl.id,
      JSON.stringify({
        load_number: 'LD-SPOT-1',
        origin: 'Ljubljana',
        destination: 'Munich',
        status: 'draft',
        approval_status: 'pending_review',
        approval_reason: 'Margin 8.5% is below 15% threshold',
        margin_percent: 8.5,
        target_rate_eur: 1100,
        agreed_rate_eur: 1000,
        cargo_weight: 18500,
      }),
      ownerId,
    ],
  );
  const loadId = loadRow.id;

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  const errors = [];
  const apiServerErrors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', res => {
    if (res.status() >= 500) apiServerErrors.push(`${res.status()} ${res.url()}`);
  });
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === 'http://localhost:8080') {
      return route.continue({ url: route.request().url().replace('http://localhost:8080', apiUrl) });
    }
    return [webOrigin, apiOrigin, 'null'].includes(u.origin) ? route.continue() : route.abort();
  });

  // 1. Login via /auth directly to the SPOT calculator page.
  const spotPath = `${base}/projects/${project.id}/pages/${spotPage.id}`;
  await page.goto(`${opts.webUrl}/auth?next=${encodeURIComponent(spotPath)}`);
  await page.locator('#login-email').fill(userEmail(ownerId));
  await page.locator('#login-password').fill(password);
  await page.locator('#login-submit').click();
  await page.waitForURL(`${opts.webUrl}${spotPath}`, { timeout: 45_000 });

  const spotSection = page.locator('section', { hasText: 'Corridor spot calculator' }).first();
  await expect(spotSection).toBeVisible();
  await spotSection.getByRole('button', { name: 'Calculate estimate', exact: true }).click();
  await expect(spotSection).toContainText('Break-even cost');
  await expect(spotSection).toContainText('Cost-based selling price (+12%)');
  await expect(spotSection).toContainText('Ljubljana → Munich · tautliner');
  await expect(spotSection).toContainText('Illustrative default');
  console.log('PASS SPOT default corridor calculation via real API');

  // Open overrides, change Road distance & Fuel -> stale result clears immediately -> recalculate -> Your input provenance.
  await spotSection.locator('summary', { hasText: 'Your cost assumptions (optional)' }).click();
  await spotSection.getByLabel('Road distance (km)').fill('420');
  await expect(spotSection.getByText('Break-even cost')).toHaveCount(0);
  await spotSection.getByLabel('Fuel (€/L)').fill('1.65');
  await spotSection.getByRole('button', { name: 'Calculate estimate', exact: true }).click();
  await expect(spotSection).toContainText('Distance: 420 km · Your input');
  await expect(spotSection).toContainText('Fuel (€/L): Your input');
  console.log('PASS SPOT stale clearing on edit + custom cost overrides provenance');

  // 2. Control Tower (Load map + Tender monitoring + Margin Approval persisted in vectra_test).
  await page.goto(`${opts.webUrl}${base}/tower`);
  await expect(page.getByRole('tab', { name: 'Load map', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Tender monitoring', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tender monitoring', exact: true })).toBeVisible();
  await expect(page.getByText('LD-SPOT-1')).toBeVisible();
  await page.getByText('LD-SPOT-1').first().click();
  await expect(page.getByRole('heading', { name: 'LD-SPOT-1' })).toBeVisible();
  await page.getByRole('button', { name: /Approve Margin & Start Waterfall/ }).click();
  await expect.poll(async () => {
    const r = await db.query(`SELECT props->>'approval_status' AS st FROM collection_records WHERE id = $1`, [loadId]);
    return r.rows[0]?.st;
  }, { timeout: 10_000 }).toBe('approved');
  console.log('PASS Control Tower tender funnel & real margin approval in vectra_test');

  // 3. Responsive & light/dark checks on SPOT page & Control Tower (before archiving project).
  for (const [width, height, theme] of [[1280, 800, 'light'], [1280, 800, 'dark'], [390, 844, 'light'], [390, 844, 'dark']]) {
    await page.setViewportSize({ width, height });
    for (const route of [spotPath, `${base}/tower?view=tenders`]) {
      await page.goto(`${opts.webUrl}${route}`);
      await page.evaluate(t => document.documentElement.classList.toggle('dark', t === 'dark'), theme);
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert.equal(overflow, false, `Horizontal overflow on ${route} at ${width}px ${theme}`);
    }
    console.log(`PASS responsive/theme check ${width}px ${theme} (SPOT + Tower)`);
  }

  // 4. Verify newly added Archive project UI button.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${opts.webUrl}${base}/projects/${project.id}`);
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.waitForURL(`${opts.webUrl}${base}/projects`, { timeout: 20_000 });
  const archivedCheck = await db.query(`SELECT archived_at IS NOT NULL AS archived FROM projects WHERE id = $1`, [project.id]);
  assert.equal(archivedCheck.rows[0]?.archived, true);
  console.log('PASS Project Archive button archived project in vectra_test');

  // 5. Cross-tenant isolation check via real API.
  await apiJson(`v1/projects/${project.id}`, outsiderToken, undefined, 'GET', [403, 404]);
  await apiJson(`v1/tendering/loads/${loadId}/margin-approve`, outsiderToken, {}, 'POST', [403, 404]);
  const outsiderFunnel = await apiJson('v1/tendering/control-tower/funnel', outsiderToken);
  assert.equal(outsiderFunnel.stages.pending_review.length + outsiderFunnel.stages.queued.length + outsiderFunnel.stages.booked.length, 0);
  console.log('PASS cross-tenant SPOT/Project/Tower isolation enforced');

  assert.deepEqual(apiServerErrors, [], `Unexpected 5xx responses: ${apiServerErrors.join(', ')}`);
  assert.deepEqual(errors, []);
  console.log('ALL AUTHENTICATED SPOT & CONTROL TOWER E2E CHECKS PASSED');
} finally {
  await browser?.close();
  if (webProc && webProc.exitCode === null) webProc.kill('SIGKILL');
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  try {
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[ownerId, outsiderId]]);
    await db.query('DELETE FROM companies WHERE id = ANY($1::uuid[])', [[companyId, foreignCompanyId]]);
  } finally {
    await db.end();
  }
}
