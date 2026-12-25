#!/usr/bin/env node
/**
 * Isolated authenticated end-to-end Playwright test for CRM + Dispatch Today + Quick Assign.
 *
 * Uses:
 * - `.env.test.local` (enforces DATABASE_URL -> /vectra_test on loopback and NODE_ENV=test)
 * - Isolated loopback API server (default http://127.0.0.1:8086)
 * - Isolated Workspaces Next.js server (default http://127.0.0.1:3012)
 * - Real Chromium against real PostgreSQL vectra_test rows (no mocked API routes)
 *
 * Never touches production DB (vectra_postgres:5433) and never logs passwords/tokens.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiRequire = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { chromium, expect } = apiRequire('@playwright/test');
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
const userEmail = id => `${id}@crm-e2e.invalid`;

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
    `INSERT INTO companies (id, name) VALUES ($1, 'CRM E2E Primary'), ($2, 'CRM E2E Foreign')`,
    [companyId, foreignCompanyId],
  );
  const hash = await apiRequire('bcrypt').hash(password, 4);
  for (const [id, comp] of [[ownerId, companyId], [outsiderId, foreignCompanyId]]) {
    await db.query(
      `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
       VALUES ($1, $2, $3, $4, 'CRM', 'Tester', 'admin', true)`,
      [id, comp, userEmail(id), hash],
    );
  }
  const ws = await workspacesService.createDefaultWorkspace(companyId, 'CRM E2E Primary', ownerId);
  await workspacesService.createDefaultWorkspace(foreignCompanyId, 'CRM E2E Foreign', outsiderId);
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

  // Grant action.load.assign capability to disposable company via real API.
  await apiJson('v1/actions/grants', ownerToken, { action_kind: 'action.load.assign' });

  // Seed 3 real CRM clients via API.
  const redRes = await apiJson('v1/crm/clients', ownerToken, {
    name: 'Adria Blocked Logistics',
    country: 'SI',
    vat_id: 'SI11111111',
    email: 'blocked@crm-e2e.invalid',
    credit_limit: 5000,
    default_rate_eur: 900,
  });
  const amberRes = await apiJson('v1/crm/clients', ownerToken, {
    name: 'Bumble Amber Freight',
    country: 'DE',
    vat_id: 'DE22222222',
    email: 'amber@crm-e2e.invalid',
    credit_limit: 5000,
    default_rate_eur: 700,
  });
  const greenRes = await apiJson('v1/crm/clients', ownerToken, {
    name: 'Zebra Green Transport',
    country: 'AT',
    vat_id: 'AT33333333',
    email: 'green@crm-e2e.invalid',
    credit_limit: 5000,
    default_rate_eur: 800,
  });
  const redId = redRes.client.id;
  const amberId = amberRes.client.id;
  const greenId = greenRes.client.id;

  // Set realistic balances, an overdue invoice on red client, and synced email evidence in vectra_test.
  await db.query(`UPDATE clients SET outstanding_balance = 1500 WHERE id = $1`, [redId]);
  await db.query(`UPDATE clients SET outstanding_balance = 4250 WHERE id = $1`, [amberId]);
  await db.query(`UPDATE clients SET outstanding_balance = 1000 WHERE id = $1`, [greenId]);
  await db.query(
    `INSERT INTO invoices (company_id, client_id, number, description, amount_net, vat_treatment, amount_total, status, issued_at, due_at, approved_at)
     VALUES ($1, $2, 'INV-E2E-OVERDUE', 'Overdue test freight', 1500, 'standard', 1500, 'approved', CURRENT_DATE - 45, CURRENT_DATE - 10, NOW() - INTERVAL '45 days')`,
    [companyId, redId],
  );
  await db.query(
    `INSERT INTO email_messages (company_id, client_id, sender_email, recipient_emails, subject, body_preview, received_at, is_draft)
     VALUES ($1, $2, 'dispatch@crm-e2e.invalid', ARRAY['blocked@crm-e2e.invalid'], 'CRM E2E Reminder INV-E2E-OVERDUE', 'Please settle overdue invoice INV-E2E-OVERDUE.', NOW() - INTERVAL '2 hours', FALSE)`,
    [companyId, redId],
  );

  // Seed Loads collection + open draft load LD-REAL-1 (green client) and LD-REAL-2 (blocked red client).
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
        load_number: 'LD-REAL-1',
        status: 'draft',
        client: greenId,
        offered_rate_eur: 600,
        weight_kg: 12000,
        pallets: 18,
      }),
      ownerId,
    ],
  );
  const { rows: [blockedLoadRow] } = await db.query(
    `INSERT INTO collection_records (company_id, collection_id, props, created_by)
     VALUES ($1, $2, $3::jsonb, $4) RETURNING id`,
    [
      companyId,
      loadsColl.id,
      JSON.stringify({
        load_number: 'LD-REAL-2',
        status: 'draft',
        client: redId,
        offered_rate_eur: 600,
        weight_kg: 8000,
        pallets: 10,
      }),
      ownerId,
    ],
  );
  const loadId = loadRow.id;
  const blockedLoadId = blockedLoadRow.id;

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  const errors = [];
  const registerPage = p => {
    p.setDefaultTimeout(15_000);
    p.on('pageerror', err => errors.push(err.message));
  };
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    return [webOrigin, apiOrigin, 'null'].includes(u.origin) ? route.continue() : route.abort();
  });

  const apiServerErrors = [];
  const page = await context.newPage();
  registerPage(page);
  page.on('console', msg => { if (msg.type() === 'error') console.error('[browser console]', msg.text()); });
  page.on('response', res => {
    if (res.status() >= 500) apiServerErrors.push(`${res.status()} ${res.url()}`);
    if (res.status() >= 400) console.error('[http]', res.status(), res.url());
  });

  // 1. Real login through /auth -> CRM /clients.
  await page.goto(`${opts.webUrl}/auth?next=${encodeURIComponent(`${base}/clients`)}`);
  await page.locator('#login-email').fill(userEmail(ownerId));
  await page.locator('#login-password').fill(password);
  const loginResPromise = page.waitForResponse(r => r.url().includes('/api/auth/login') && r.request().method() === 'POST');
  await page.locator('#login-submit').click();
  const loginRes = await loginResPromise;
  console.log('LOGIN_HTTP_STATUS=' + loginRes.status());
  await page.waitForURL(`${opts.webUrl}${base}/clients`, { timeout: 20_000 });

  const list = page.getByRole('list', { name: 'Clients', exact: true });
  const items = list.getByRole('listitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Adria Blocked Logistics');
  await expect(items.nth(0)).toContainText('1 overdue invoice');
  await expect(items.nth(1)).toContainText('Bumble Amber Freight');
  await expect(items.nth(2)).toContainText('Zebra Green Transport');
  console.log('PASS CRM list loaded real PostgreSQL clients sorted by risk');

  // Search & risk filter + Clear filters focus return.
  const search = page.getByRole('searchbox', { name: 'Search clients' });
  await search.fill('Zebra');
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(items).toHaveCount(3);
  await expect(search).toBeFocused();

  // Open ClientRiskDrawer -> Emails tab -> Open full page in new tab.
  await list.getByRole('button', { name: /^Review Adria Blocked Logistics/ }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('1 overdue invoice');
  await drawer.getByRole('tab', { name: 'Emails', exact: true }).click();
  await expect(drawer).toContainText('CRM E2E Reminder INV-E2E-OVERDUE');
  const fullLink = drawer.getByRole('link', { name: /Open full page/ });
  const [fullTab] = await Promise.all([context.waitForEvent('page'), fullLink.click()]);
  registerPage(fullTab);
  await fullTab.waitForLoadState('domcontentloaded');
  await expect(fullTab.getByRole('heading', { name: 'Adria Blocked Logistics', level: 1 })).toBeVisible();
  await expect(fullTab.getByRole('main').last()).toContainText('CRM E2E Reminder INV-E2E-OVERDUE');
  assert.equal(await fullTab.evaluate(() => window.opener === null), true);
  await fullTab.close();
  await drawer.getByRole('button', { name: /^Close/ }).click();
  console.log('PASS CRM drawer evidence, synced PostgreSQL email and full-page new tab');

  // 2. Navigate to Dispatch Today (/dashboard) -> credit block badge & Quick Assign credit guardrails.
  await page.goto(`${opts.webUrl}${base}/dashboard`);
  await expect(page.getByText('LD-REAL-1', { exact: true })).toBeVisible();
  await expect(page.getByText('LD-REAL-2', { exact: true })).toBeVisible();
  const blockedRow = page.getByRole('option').filter({ hasText: 'LD-REAL-2' });
  await expect(blockedRow).toContainText('Credit blocked: Overdue payment history');
  await expect(blockedRow.getByRole('button', { name: 'Assign', exact: true })).toBeDisabled();
  const eligibleRow = page.getByRole('option').filter({ hasText: 'LD-REAL-1' });
  await eligibleRow.getByRole('button', { name: 'Assign', exact: true }).click();
  const assignDialog = page.getByRole('dialog');
  const clientSelect = assignDialog.locator('#quick-assign-client');
  const amountInput = assignDialog.locator('#quick-assign-amount');
  const submitAssign = assignDialog.getByRole('button', { name: 'Assign Load', exact: true });

  // Attempt 1: Blocked overdue client -> real 403 / failed invocation blocks assignment.
  await clientSelect.selectOption(redId);
  await expect(assignDialog).toContainText('CRM credit block');
  await submitAssign.click();
  await expect(assignDialog.getByRole('alert')).toContainText(/overdue/i);
  const afterRed = await db.query(`SELECT props FROM collection_records WHERE id = $1`, [loadId]);
  assert.equal(afterRed.rows[0].props.status, 'draft');
  console.log('PASS Quick Assign blocked overdue client at server & preserved draft in vectra_test');

  // Attempt 2: Green client over limit (1000 + 4500 > 5000) -> semaphore + real 403 block.
  await clientSelect.selectOption(greenId);
  await amountInput.fill('4500');
  await expect(assignDialog).toContainText('Projected Credit Above Limit');
  await submitAssign.click();
  await expect(assignDialog.getByRole('alert')).toContainText(/credit limit/i);
  const afterOver = await db.query(`SELECT props FROM collection_records WHERE id = $1`, [loadId]);
  assert.equal(afterOver.rows[0].props.status, 'draft');
  console.log('PASS Quick Assign blocked over-limit amount at server & preserved draft in vectra_test');

  // Attempt 3: Valid green client + 600 EUR -> persists assignment in vectra_test.
  await amountInput.fill('600');
  await assignDialog.locator('#carrierName').fill('Adria Carrier');
  await submitAssign.click();
  await expect(assignDialog).toBeHidden({ timeout: 15_000 });
  const afterValid = await db.query(`SELECT props FROM collection_records WHERE id = $1`, [loadId]);
  assert.equal(afterValid.rows[0].props.status, 'assigned');
  assert.equal(afterValid.rows[0].props.client, greenId);
  assert.equal(afterValid.rows[0].props.agreed_rate, 600);
  assert.equal(afterValid.rows[0].props.carrier, 'Adria Carrier');
  console.log('PASS Quick Assign persisted valid assignment in PostgreSQL vectra_test');

  // 3. Cross-tenant isolation check via real API.
  await apiJson(`v1/crm/clients/${redId}`, outsiderToken, undefined, 'GET', [403, 404]);
  const outsiderToday = await apiJson('v1/fleet/dispatch/today', outsiderToken);
  assert.equal(outsiderToday.loads.length, 0);
  await apiJson('v1/actions/invoke', outsiderToken, {
    action_kind: 'action.load.assign',
    input: { load_id: blockedLoadId, client_id: greenId, load_amount: 100 },
  }, 'POST', [403, 404]);
  console.log('PASS cross-tenant CRM and Quick Assign isolation enforced');

  // 4. Responsive & Light/Dark checks on live pages.
  for (const [width, height, theme] of [[1280, 800, 'light'], [1280, 800, 'dark'], [390, 844, 'light'], [390, 844, 'dark']]) {
    await page.setViewportSize({ width, height });
    for (const route of [`${base}/clients`, `${base}/dashboard`]) {
      await page.goto(`${opts.webUrl}${route}`);
      await page.evaluate(t => document.documentElement.classList.toggle('dark', t === 'dark'), theme);
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert.equal(overflow, false, `Horizontal overflow on ${route} at ${width}px ${theme}`);
    }
    console.log(`PASS responsive/theme check ${width}px ${theme} (clients + today)`);
  }
  assert.deepEqual(apiServerErrors, [], `Unexpected 5xx responses: ${apiServerErrors.join(', ')}`);
  assert.deepEqual(errors, []);
  console.log('ALL AUTHENTICATED CRM & QUICK ASSIGN E2E CHECKS PASSED');
} catch (err) {
  console.error('E2E_ERROR:', err?.message ?? err);
  process.exitCode = 1;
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
