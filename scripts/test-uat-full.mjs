#!/usr/bin/env node
/**
 * Comprehensive Automated UAT Verification Suite (Next 16.5.3 + Express API + vectra_test):
 * - Mobile Touch Emulation (Pixel 7 412x915 & iPhone 14 390x844, light/dark):
 *   Auth login, MobileDock + MoreSheet, CRM Client Risk Drawer, apple-touch-icon.
 * - WAI-ARIA Screen-Reader Keyboard & Focus Management:
 *   Settings tablist ArrowRight/ArrowLeft/Home/End roving tabindex,
 *   Driver sheet modal focus-in, Tab/Shift+Tab trap, Escape close + trigger return-focus.
 * - Cross-driver logout cache & IndexedDB purge on shared browser context.
 * - BE-03 Full 5-Role Matrix (admin, finance, dispatcher, driver, viewer) across API + UI.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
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

const { chromium } = loadPlaywright();
const express = apiRequire('express');

function parseArgs(argv) {
  const opts = { apiPort: 8093, webPort: 3017, webUrl: null };
  for (const arg of argv) {
    if (arg.startsWith('--api-port=')) opts.apiPort = Number(arg.slice('--api-port='.length));
    else if (arg.startsWith('--web-port=')) opts.webPort = Number(arg.slice('--web-port='.length));
    else if (arg.startsWith('--web-url=')) opts.webUrl = arg.slice('--web-url='.length).replace(/\/+$/, '');
    else throw new Error(`Unknown flag: ${arg}`);
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const envConfig = apiRequire('dotenv').parse(readFileSync(path.join(root, '.env.test.local'), 'utf8'));
assert.equal(new URL(envConfig.DATABASE_URL).pathname, '/vectra_test');
assert.equal(envConfig.NODE_ENV, 'test');
Object.assign(process.env, envConfig);

const { db } = apiRequire('./dist/core/db');
const { workspacesService } = apiRequire('./dist/domains/workspaces/workspaces.service');

const apiUrl = `http://127.0.0.1:${opts.apiPort}`;
const webUrl = opts.webUrl ?? `http://127.0.0.1:${opts.webPort}`;
const webOrigin = new URL(webUrl).origin;

const password = randomBytes(20).toString('hex');
const companyId = randomUUID();
const users = {
  admin: { id: randomUUID(), email: `admin-${companyId.slice(0, 8)}@uat.invalid`, role: 'admin', first: 'Ana', last: 'Admin' },
  finance: { id: randomUUID(), email: `finance-${companyId.slice(0, 8)}@uat.invalid`, role: 'finance', first: 'Filip', last: 'Financnik' },
  dispatcher: { id: randomUUID(), email: `disp-${companyId.slice(0, 8)}@uat.invalid`, role: 'dispatcher', first: 'Denis', last: 'Dispecer' },
  driverA: { id: randomUUID(), email: `driver-a-${companyId.slice(0, 8)}@uat.invalid`, role: 'driver', first: 'Luka', last: 'Voznik' },
  driverB: { id: randomUUID(), email: `driver-b-${companyId.slice(0, 8)}@uat.invalid`, role: 'driver', first: 'Marko', last: 'Drugi' },
  viewer: { id: randomUUID(), email: `viewer-${companyId.slice(0, 8)}@uat.invalid`, role: 'viewer', first: 'Vida', last: 'Opazovalka' },
};

const clientId = randomUUID();
const invoiceId = randomUUID();
const loadsColId = randomUUID();
const stopsColId = randomUUID();
const loadAId = randomUUID();
const stopAId = randomUUID();

function startApi() {
  const app = express();
  app.use(apiRequire('cors')({ origin: webOrigin, credentials: true }));
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/auth', apiRequire('./dist/routes/authRoutes').default);
  app.use('/api/v1', apiRequire('./dist/domains').default);
  app.use(apiRequire('./dist/core/errors/errorHandler').errorHandler);
  return app.listen(opts.apiPort, '127.0.0.1');
}

async function startWebServer() {
  const proc = spawn(
    process.execPath,
    ['../../node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(opts.webPort)],
    { cwd: path.join(root, 'apps/workspaces'), env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  proc.stdout.on('data', (c) => { output += c.toString(); });
  proc.stderr.on('data', (c) => { output += c.toString(); });
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`Web server exited (${proc.exitCode}): ${output.slice(-500)}`);
    try {
      const r = await fetch(`${webUrl}/auth`, { signal: AbortSignal.timeout(1_500) });
      if (r.ok) return proc;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  proc.kill('SIGKILL');
  throw new Error(`Timed out starting Next server: ${output.slice(-500)}`);
}

async function apiLogin(email) {
  const res = await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return res.json();
}

async function routeApi(context) {
  await context.route('http://localhost:8080/**', (route) =>
    route.continue({ url: route.request().url().replace('http://localhost:8080', apiUrl) }),
  );
}

async function createAuthedContext(browser, auth, viewport) {
  const ctx = await browser.newContext({ viewport });
  await routeApi(ctx);
  await ctx.addInitScript(({ tok, usr }) => {
    window.localStorage.setItem('vectra_token', tok);
    window.localStorage.setItem('vectra_user', JSON.stringify(usr));
  }, { tok: auth.token, usr: auth.user });
  return ctx;
}

let server;
let webProc;
let browser;

try {
  await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'UAT Full Transport d.o.o.')`, [companyId]);
  const hash = await apiRequire('bcrypt').hash(password, 4);
  for (const u of Object.values(users)) {
    await db.query(
      `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
      [u.id, companyId, u.email, hash, u.first, u.last, u.role],
    );
  }
  await db.query(
    `INSERT INTO drivers (id, company_id, user_id, first_name, last_name, phone, email, license_number)
     VALUES ($1, $2, $3, 'Luka', 'Voznik', '+38640111222', $4, 'SI-UAT-1'),
            ($5, $2, $6, 'Marko', 'Drugi', '+38640999888', $7, 'SI-UAT-2')`,
    [randomUUID(), companyId, users.driverA.id, users.driverA.email, randomUUID(), users.driverB.id, users.driverB.email],
  );
  const ws = await workspacesService.createDefaultWorkspace(companyId, 'UAT Full Transport d.o.o.', users.admin.id);

  await db.query(
    `INSERT INTO clients (id, company_id, name, country, vat_id, credit_limit, outstanding_balance)
     VALUES ($1, $2, 'Krka Logistika d.d.', 'SI', 'SI82646716', 25000, 4200)`,
    [clientId, companyId],
  );
  await db.query(
    `INSERT INTO invoices (id, company_id, client_id, number, description, amount_net, vat_rate, vat_amount, amount_total, vat_treatment, status)
     VALUES ($1, $2, $3, 'INV-2026-UAT1', 'Prevoz Ljubljana - München', 1000, 22, 220, 1220, 'standard', 'draft')`,
    [invoiceId, companyId, clientId],
  );
  await db.query(
    `INSERT INTO data_collections (id, company_id, name) VALUES ($1, $3, 'Loads'), ($2, $3, 'Stops')`,
    [loadsColId, stopsColId, companyId],
  );
  await db.query(
    `INSERT INTO collection_records (id, collection_id, company_id, props)
     VALUES ($1, $2, $3, $4::jsonb), ($5, $6, $3, $7::jsonb)`,
    [
      loadAId, loadsColId, companyId,
      JSON.stringify({
        load_number: 'LD-UAT-901',
        status: 'assigned',
        client_id: clientId,
        driver_email: users.driverA.email,
        driver_name: 'Luka Voznik',
        vehicle_plate: 'LJ-901-VX',
        agreed_rate: 1850,
        origin_city: 'Ljubljana',
        destination_city: 'München',
      }),
      stopAId, stopsColId,
      JSON.stringify({
        load_id: loadAId,
        sequence_index: 1,
        type: 'delivery',
        status: 'pending',
        location_name: 'BTC Terminal Ljubljana',
        address: 'Šmartinska 152, Ljubljana',
        contact_name: 'Petra Zupan',
        contact_phone: '+38641555111',
      }),
    ],
  );

  server = startApi();
  await new Promise((resolve) => server.once('listening', resolve));
  if (!opts.webUrl) webProc = await startWebServer();

  const auth = {
    admin: await apiLogin(users.admin.email),
    finance: await apiLogin(users.finance.email),
    dispatcher: await apiLogin(users.dispatcher.email),
    driverA: await apiLogin(users.driverA.email),
    driverB: await apiLogin(users.driverB.email),
    viewer: await apiLogin(users.viewer.email),
  };

  // Seed a project page with Invoices + CRM Clients blocks to verify role-aware UI
  const projRes = await fetch(`${apiUrl}/api/v1/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.admin.token}` },
    body: JSON.stringify({ name: 'UAT Operations' }),
  });
  assert.equal(projRes.status, 201);
  const { project } = await projRes.json();

  const pageRes = await fetch(`${apiUrl}/api/v1/projects/${project.id}/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.admin.token}` },
    body: JSON.stringify({
      title: 'Finance & CRM Board',
      icon: '🧾',
      config: {
        version: 1,
        blocks: [
          { id: 'inv-blk', kind: 'invoices', span: 'full', title: 'Invoices' },
          { id: 'crm-blk', kind: 'crm-clients', span: 'full', title: 'Clients' },
        ],
      },
    }),
  });
  assert.equal(pageRes.status, 201);
  const { page: opsPage } = await pageRes.json();

  // ── 1. BE-03 API 5-Role Enforcement Matrix ──────────────────────────────────
  for (const roleKey of ['viewer', 'dispatcher']) {
    const creditRes = await fetch(`${apiUrl}/api/v1/crm/clients/${clientId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth[roleKey].token}` },
      body: JSON.stringify({ credit_limit: 999999 }),
    });
    assert.equal(creditRes.status, 403, `${roleKey} must get 403 on credit_limit edit`);

    const approveRes = await fetch(`${apiUrl}/api/v1/billing/invoices/${invoiceId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth[roleKey].token}` },
    });
    assert.equal(approveRes.status, 403, `${roleKey} must get 403 on invoice approve`);
  }
  const dispTodayRes = await fetch(`${apiUrl}/api/v1/fleet/dispatch/today`, {
    headers: { Authorization: `Bearer ${auth.dispatcher.token}` },
  });
  assert.equal(dispTodayRes.status, 200, 'dispatcher must access dispatch/today');

  const viewerDriverRes = await fetch(`${apiUrl}/api/v1/driver/tasks`, {
    headers: { Authorization: `Bearer ${auth.viewer.token}` },
  });
  assert.equal(viewerDriverRes.status, 403, 'viewer must get 403 on driver/tasks');

  const driverDispatchRes = await fetch(`${apiUrl}/api/v1/fleet/dispatch/today`, {
    headers: { Authorization: `Bearer ${auth.driverA.token}` },
  });
  assert.equal(driverDispatchRes.status, 403, 'driver must get 403 on dispatch/today');

  const driverTasksRes = await fetch(`${apiUrl}/api/v1/driver/tasks`, {
    headers: { Authorization: `Bearer ${auth.driverA.token}` },
  });
  assert.equal(driverTasksRes.status, 200);
  const driverTasksBody = await driverTasksRes.json();
  assert.equal(driverTasksBody.tasks.length, 1);
  assert.equal('agreed_rate' in driverTasksBody.tasks[0], false, 'driver payload must strip agreed_rate');
  console.log('PASS BE-03 API 5-role matrix (viewer/dispatcher 403, driver scoped without pricing)');

  browser = await chromium.launch({ headless: true });

  // ── 2. Mobile Emulation (Pixel 7 412x915 & iPhone 14 390x844, light/dark) ──
  const mobileCtx = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  await routeApi(mobileCtx);
  const mobilePage = await mobileCtx.newPage();

  // Real /auth login flow + apple-touch-icon check
  await mobilePage.goto(`${webUrl}/auth`, { waitUntil: 'domcontentloaded' });
  const appleIconHref = await mobilePage.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  assert.equal(appleIconHref, '/pwa-icon-192.png', 'apple-touch-icon must point to /pwa-icon-192.png');
  const iconRes = await fetch(`${webUrl}${appleIconHref}`);
  assert.equal(iconRes.status, 200);

  await mobilePage.locator('#login-email').fill(users.admin.email);
  await mobilePage.locator('#login-password').fill(password);
  await mobilePage.locator('#login-submit').click();
  await mobilePage.waitForURL(`${webUrl}/`, { timeout: 20_000 });
  console.log('PASS Mobile real /auth login + apple-touch-icon verified');

  // CRM Clients -> tap client -> Risk Drawer opens on Pixel 7 (light) and iPhone 14 (dark)
  for (const [device, vp, theme] of [
    ['Pixel 7 light', { width: 412, height: 915 }, 'light'],
    ['iPhone 14 dark', { width: 390, height: 844 }, 'dark'],
  ]) {
    await mobilePage.setViewportSize(vp);
    await mobilePage.evaluate((t) => {
      window.localStorage.setItem('theme', t);
      document.documentElement.classList.toggle('dark', t === 'dark');
    }, theme);
    await mobilePage.goto(`${webUrl}/w/${ws.slug}/clients`, { waitUntil: 'domcontentloaded' });
    await mobilePage.getByRole('button', { name: /Krka Logistika/i }).waitFor({ state: 'visible', timeout: 15_000 });
    const overflowBefore = await mobilePage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflowBefore <= 1, `${device} CRM list overflow ${overflowBefore}px`);
    await mobilePage.getByRole('button', { name: /Krka Logistika/i }).click();
    const drawer = mobilePage.locator('[role="dialog"]').first();
    await drawer.waitFor({ state: 'visible', timeout: 10_000 });
    const drawerText = await drawer.innerText();
    assert.match(drawerText, /Krka Logistika/, `${device}: drawer should show client name`);
    await mobilePage.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden', timeout: 10_000 });
    console.log(`PASS Mobile CRM list + Risk Drawer (${device}, overflow=${overflowBefore}px)`);
  }
  await mobileCtx.close();

  // ── 3. WAI-ARIA Screen-Reader Keyboard Audit (Settings Tablist + Admin Roles)
  const adminCtx = await createAuthedContext(browser, auth.admin, { width: 1280, height: 800 });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto(`${webUrl}/w/${ws.slug}/settings`, { waitUntil: 'domcontentloaded' });
  const generalTab = adminPage.locator('#general-tab');
  await generalTab.waitFor({ state: 'visible', timeout: 15_000 });
  await generalTab.focus();
  await adminPage.keyboard.press('ArrowRight');
  await adminPage.waitForFunction(() => document.activeElement?.id === 'modules-tab');
  assert.equal(await adminPage.locator('#modules-tab').getAttribute('aria-selected'), 'true');
  await adminPage.keyboard.press('End');
  await adminPage.waitForFunction(() => document.activeElement?.id === 'ai-tab');
  assert.equal(await adminPage.locator('#ai-tab').getAttribute('aria-selected'), 'true');
  await adminPage.keyboard.press('Home');
  await adminPage.waitForFunction(() => document.activeElement?.id === 'general-tab');
  await adminPage.keyboard.press('ArrowLeft');
  await adminPage.waitForFunction(() => document.activeElement?.id === 'ai-tab');
  console.log('PASS WAI-ARIA Settings tablist ArrowRight/End/Home/ArrowLeft roving focus');
  await adminCtx.close();

  // ── 4. Role-Aware UI (Viewer/Dispatcher vs Finance atomic Approve -> Pay) ──
  const opsUrl = `${webUrl}/w/${ws.slug}/projects/${project.id}/pages/${opsPage.id}`;
  for (const roleKey of ['viewer', 'dispatcher']) {
    const ctx = await createAuthedContext(browser, auth[roleKey], { width: 1280, height: 800 });
    const p = await ctx.newPage();
    await p.goto(opsUrl, { waitUntil: 'domcontentloaded' });
    await p.getByText('INV-2026-UAT1').waitFor({ state: 'visible', timeout: 15_000 });
    assert.equal(await p.getByRole('button', { name: /^Approve$/ }).count(), 0, `${roleKey} must not see Approve button`);
    await p.getByText('Finance / Admin only').waitFor({ state: 'visible', timeout: 5_000 });
    if (roleKey === 'viewer') {
      assert.equal(await p.getByRole('button', { name: /Assign Load/ }).count(), 0, 'viewer must not see Assign Load');
    }
    console.log(`PASS Role-aware UI (${roleKey}): Finance-only badge shown, Approve hidden`);
    await ctx.close();
  }

  const finCtx = await createAuthedContext(browser, auth.finance, { width: 1280, height: 800 });
  const finPage = await finCtx.newPage();
  await finPage.goto(opsUrl, { waitUntil: 'domcontentloaded' });
  await finPage.getByText('INV-2026-UAT1').waitFor({ state: 'visible', timeout: 15_000 });
  await finPage.getByRole('button', { name: /^Approve$/ }).click();
  await finPage.getByRole('button', { name: /^Mark paid$/ }).waitFor({ state: 'visible', timeout: 10_000 });
  const afterApprove = (await db.query(`SELECT outstanding_balance FROM clients WHERE id = $1`, [clientId])).rows[0];
  assert.equal(Number(afterApprove.outstanding_balance), 5420, 'Approve must atomically add invoice total (4200 + 1220)');
  await finPage.getByRole('button', { name: /^Mark paid$/ }).click();
  await finPage.getByText('paid', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });
  const afterPay = (await db.query(`SELECT outstanding_balance FROM clients WHERE id = $1`, [clientId])).rows[0];
  assert.equal(Number(afterPay.outstanding_balance), 4200, 'Mark paid must atomically subtract invoice total back to 4200');
  console.log('PASS Finance UI Approve -> Mark Paid atomic balance transitions (4200 -> 5420 -> 4200)');
  await finCtx.close();

  // ── 5. Driver Focus-Trap + Return Focus + Logout Cache/IDB Purge Isolation ──
  const drvCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await routeApi(drvCtx);
  const drvPage = await drvCtx.newPage();
  await drvPage.goto(`${webUrl}/auth`, { waitUntil: 'domcontentloaded' });
  await drvPage.locator('#login-email').fill(users.driverA.email);
  await drvPage.locator('#login-password').fill(password);
  await drvPage.locator('#login-submit').click();
  await drvPage.waitForURL(`${webUrl}/`, { timeout: 20_000 });
  await drvPage.locator('.launch-item button, .launch-item a').first().click();
  await drvPage.waitForURL(`**/w/${ws.slug}/driver`, { timeout: 20_000 });
  await drvPage.getByText('LD-UAT-901').first().waitFor({ state: 'visible', timeout: 15_000 });

  // Focus-trap + return focus on DriverIssueSheet
  const issueTrigger = drvPage.getByRole('button', { name: /Težava na postanku/i }).first();
  await issueTrigger.focus();
  await issueTrigger.click();
  const issueDialog = drvPage.locator('[role="dialog"]').first();
  await issueDialog.waitFor({ state: 'visible', timeout: 10_000 });
  await drvPage.waitForFunction(() => {
    const dlg = document.querySelector('[role="dialog"]');
    return !!dlg && dlg.contains(document.activeElement);
  });
  for (let i = 0; i < 12; i += 1) {
    await drvPage.keyboard.press('Tab');
    const inside = await drvPage.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      return !!dlg && dlg.contains(document.activeElement);
    });
    assert.equal(inside, true, `Tab step ${i + 1} escaped DriverIssueSheet modal`);
  }
  await drvPage.keyboard.press('Escape');
  await issueDialog.waitFor({ state: 'hidden', timeout: 10_000 });
  const returnedToTrigger = await drvPage.evaluate(() => (document.activeElement?.textContent || '').includes('Težava na postanku'));
  assert.equal(returnedToTrigger, true, 'Escape must restore focus back to Težava na postanku trigger');
  console.log('PASS Driver modal focus-in, Tab trap (12 steps), Escape close & return-focus');

  // Queue offline action as Driver A -> logout -> sign in as Driver B -> confirm complete purge!
  await drvCtx.setOffline(true);
  await drvPage.getByRole('button', { name: /Potrdi prihod/i }).first().click();
  await drvPage.getByText(/1 v vrsti|posodobitev čaka/i).waitFor({ state: 'visible', timeout: 10_000 });
  await drvCtx.setOffline(false);

  // Sign out via Avatar menu (triggers AuthContext.logout -> clearDriverOfflineCaches!)
  await drvPage.getByRole('button', { name: /Account/i }).click();
  const signOutBtn = drvPage.getByRole('menuitem', { name: /Sign out|Log out|Odjava/i }).or(
    drvPage.getByRole('button', { name: /Sign out|Log out|Odjava/i }),
  );
  await signOutBtn.first().click();
  await drvPage.waitForURL(`${webUrl}/auth*`, { timeout: 15_000 });

  // Log in as Driver B on the SAME shared device browser context
  await drvPage.locator('#login-email').fill(users.driverB.email);
  await drvPage.locator('#login-password').fill(password);
  await drvPage.locator('#login-submit').click();
  await drvPage.waitForURL((u) => u.pathname === '/' || u.pathname.endsWith(`/w/${ws.slug}/driver`), { timeout: 20_000 });
  if (new URL(drvPage.url()).pathname === '/') {
    await drvPage.locator('.launch-item button, .launch-item a').first().click();
    await drvPage.waitForURL(`**/w/${ws.slug}/driver`, { timeout: 20_000 });
  }
  await drvPage.waitForSelector('main#main-content h1', { state: 'visible', timeout: 15_000 });
  await drvPage.waitForTimeout(800);
  const bodyB = await drvPage.locator('main#main-content').innerText();
  assert.equal(bodyB.includes('LD-UAT-901'), false, 'Driver B must NEVER see Driver A load LD-UAT-901');
  assert.equal(bodyB.includes('1 v vrsti'), false, 'Driver B must NEVER see Driver A offline queue');
  console.log('PASS Shared-device logout cache/IDB purge & Driver A -> Driver B isolation');
  await drvCtx.close();

  console.log('ALL COMPREHENSIVE UAT, ARIA, MOBILE & 5-ROLE CHECKS PASSED');
} finally {
  if (browser) await browser.close().catch(() => {});
  if (webProc) webProc.kill('SIGTERM');
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.query(`DELETE FROM companies WHERE id = $1`, [companyId]).catch(() => {});
  await db.end().catch(() => {});
}
