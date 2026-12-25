#!/usr/bin/env node
/**
 * Isolated real-browser E2E + UI visual audit for Driver-first PWA (MVP-PWA-01).
 * Runs against real Express API + Workspaces Next.js + PostgreSQL `vectra_test`.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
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
  const opts = {
    apiPort: 8089,
    webPort: 3014,
    screenshotsDir: null,
  };
  for (const arg of argv) {
    if (arg.startsWith('--api-port=')) opts.apiPort = Number(arg.slice('--api-port='.length));
    else if (arg.startsWith('--web-port=')) opts.webPort = Number(arg.slice('--web-port='.length));
    else if (arg.startsWith('--screenshots-dir=')) opts.screenshotsDir = arg.slice('--screenshots-dir='.length);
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
const webUrl = `http://127.0.0.1:${opts.webPort}`;

const password = randomBytes(24).toString('hex');
const companyId = randomUUID();
const driverUserId = randomUUID();
const driverProfileId = randomUUID();
const clientAId = randomUUID();
const clientBId = randomUUID();
const loadsColId = randomUUID();
const stopsColId = randomUUID();
const load1Id = randomUUID();
const load2Id = randomUUID();
const stop1PickupId = randomUUID();
const stop1DeliveryId = randomUUID();
const stop2DeliveryId = randomUUID();
const driverEmail = `driver-${driverUserId}@driver-pwa-e2e.invalid`;

// Real 16x16 PNG sample for POD camera upload check
const samplePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAKklEQVR42mP8z8Dw/z8DLsDEwMDAxMDAwMTAxMDAwMTAxMDAwMTAxMAwAABqfwP/7m7mOQAAAABJRU5ErkJggg==',
  'base64',
);

function startApi() {
  const app = express();
  app.use(apiRequire('cors')({ origin: webUrl, credentials: true }));
  app.use(express.json({ limit: '4mb' }));
  app.use('/api/auth', apiRequire('./dist/routes/authRoutes').default);
  app.use('/api/v1', apiRequire('./dist/domains').default);
  app.use('/uploads', express.static(path.resolve(root, 'uploads')));
  app.use(apiRequire('./dist/core/errors/errorHandler').errorHandler);
  return app.listen(opts.apiPort, '127.0.0.1');
}

async function startWebServer() {
  const env = {
    ...process.env,
    NEXT_PUBLIC_API_URL: apiUrl,
    NEXT_PUBLIC_WORKSPACES_URL: webUrl,
  };
  const proc = spawn(
    process.execPath,
    ['../../node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', String(opts.webPort)],
    { cwd: path.join(root, 'apps/workspaces'), env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  proc.stdout.on('data', (chunk) => { output += chunk.toString(); });
  proc.stderr.on('data', (chunk) => { output += chunk.toString(); });

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Next dev exited (${proc.exitCode}): ${output.slice(-800)}`);
    }
    try {
      const r = await fetch(`${webUrl}/manifest.webmanifest`, { signal: AbortSignal.timeout(2_000) });
      if (r.ok) return proc;
    } catch { /* retry */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  proc.kill('SIGKILL');
  throw new Error(`Timed out starting Next dev server: ${output.slice(-800)}`);
}

async function saveShot(page, name) {
  if (!opts.screenshotsDir) return;
  mkdirSync(opts.screenshotsDir, { recursive: true });
  await page.screenshot({ path: path.join(opts.screenshotsDir, name), fullPage: true });
}

async function auditLayout(page, label, checkTouchTargets = false) {
  const report = await page.evaluate((enforceTouch) => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const mainCount = document.querySelectorAll('main').length;
    const h1Count = [...document.querySelectorAll('h1')].filter(isVisible).length;
    const headings = [...document.querySelectorAll('h1, h2, h3, h4')].filter(isVisible).map((el) => Number(el.tagName[1]));
    let headingSkip = false;
    for (let i = 1; i < headings.length; i += 1) {
      if (headings[i] - headings[i - 1] > 1) headingSkip = true;
    }
    const overflowX = document.documentElement.scrollWidth - window.innerWidth;
    const smallTargets = [];
    if (enforceTouch) {
      const rootEl = document.querySelector('.drv-root');
      if (rootEl) {
        for (const el of rootEl.querySelectorAll('button, a[href]')) {
          if (!isVisible(el)) continue;
          const rect = el.getBoundingClientRect();
          if (rect.height < 42) {
            smallTargets.push({ text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40), h: Math.round(rect.height) });
          }
        }
      }
    }
    return { mainCount, h1Count, headings, headingSkip, overflowX, smallTargets };
  }, checkTouchTargets);

  assert.equal(report.mainCount, 1, `${label}: expected 1 <main>, got ${report.mainCount}`);
  assert.equal(report.h1Count, 1, `${label}: expected 1 visible <h1>, got ${report.h1Count}`);
  assert.equal(report.headingSkip, false, `${label}: skipped heading level in [${report.headings.join(',')}]`);
  assert.ok(report.overflowX <= 1, `${label}: horizontal overflow ${report.overflowX}px`);
  if (checkTouchTargets) {
    assert.deepEqual(report.smallTargets, [], `${label}: touch targets < 42px found: ${JSON.stringify(report.smallTargets)}`);
  }
  console.log(`PASS layout ${label} (headings=[${report.headings.join(',')}], overflow=${report.overflowX}px)`);
}

let server;
let webProc;
let browser;
const tempPodFile = path.join(root, 'uploads', `tmp-driver-test-${randomUUID()}.png`);

try {
  mkdirSync(path.join(root, 'uploads'), { recursive: true });
  writeFileSync(tempPodFile, samplePng);

  await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'Alpe Transport E2E')`, [companyId]);
  const hash = await apiRequire('bcrypt').hash(password, 4);
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES ($1, $2, $3, $4, 'Luka', 'Novak', 'driver', TRUE)`,
    [driverUserId, companyId, driverEmail, hash],
  );
  await db.query(
    `INSERT INTO drivers (id, company_id, user_id, first_name, last_name, phone, email, license_number)
     VALUES ($1, $2, $3, 'Luka', 'Novak', '+38640111222', $4, 'SI-44821')`,
    [driverProfileId, companyId, driverUserId, driverEmail],
  );
  const ws = await workspacesService.createDefaultWorkspace(companyId, 'Alpe Transport E2E', driverUserId);

  await db.query(
    `INSERT INTO clients (id, company_id, name, country)
     VALUES ($1, $3, 'Mercator Logistika d.o.o.', 'SI'), ($2, $3, 'Lek Farmacija d.d.', 'SI')`,
    [clientAId, clientBId, companyId],
  );
  await db.query(
    `INSERT INTO data_collections (id, company_id, name)
     VALUES ($1, $3, 'Loads'), ($2, $3, 'Stops')`,
    [loadsColId, stopsColId, companyId],
  );
  await db.query(
    `INSERT INTO collection_records (id, collection_id, company_id, props)
     VALUES ($1, $3, $4, $5::jsonb), ($2, $3, $4, $6::jsonb)`,
    [
      load1Id,
      load2Id,
      loadsColId,
      companyId,
      JSON.stringify({
        load_number: 'VCT-2026-410',
        status: 'assigned',
        client: clientAId,
        agreed_rate: 1650,
        driver: 'Luka Novak',
        driver_id: driverProfileId,
        driver_email: driverEmail,
        tractor_plate: 'LJ-482-KT',
        trailer_plate: 'LJ-991-TR',
      }),
      JSON.stringify({
        load_number: 'VCT-2026-411',
        status: 'assigned',
        client: clientBId,
        agreed_rate: 920,
        driver: 'Luka Novak',
        driver_id: driverProfileId,
        driver_email: driverEmail,
        tractor_plate: 'LJ-482-KT',
        trailer_plate: 'LJ-991-TR',
      }),
    ],
  );
  await db.query(
    `INSERT INTO collection_records (id, collection_id, company_id, props)
     VALUES ($1, $4, $5, $6::jsonb), ($2, $4, $5, $7::jsonb), ($3, $4, $5, $8::jsonb)`,
    [
      stop1PickupId,
      stop1DeliveryId,
      stop2DeliveryId,
      stopsColId,
      companyId,
      JSON.stringify({
        load: load1Id,
        sequence_index: 1,
        stop_type: 'pickup',
        location_name: 'Luka Koper — Terminal 2',
        address: 'Vojkovo nabrežje 38, 6000 Koper',
        eta: '2026-12-25T08:30:00.000Z',
        status: 'pending',
        contact_name: 'Marko Vidmar',
        contact_phone: '+38656656100',
        instructions: 'Vhod pri vratarnici B, javite se na rampi 4. Obvezen odsevni jopič.',
      }),
      JSON.stringify({
        load: load1Id,
        sequence_index: 2,
        stop_type: 'delivery',
        location_name: 'BTC Logistični center Ljubljana',
        address: 'Letališka cesta 29, 1000 Ljubljana',
        eta: '2026-12-25T12:15:00.000Z',
        status: 'pending',
        contact_name: 'Petra Zupan',
        contact_phone: '+38615851100',
        instructions: 'Predaja na rampi 7. Obvezen podpis prejemnika in fotografija CMR.',
      }),
      JSON.stringify({
        load: load2Id,
        sequence_index: 1,
        stop_type: 'delivery',
        location_name: 'Maribor Cona Tezno — Skladišče C',
        address: 'Perhavčeva ulica 18, 2000 Maribor',
        eta: '2026-12-25T15:45:00.000Z',
        status: 'pending',
        contact_name: 'Gregor Kos',
        contact_phone: '+38624501200',
      }),
    ],
  );

  server = startApi();
  await new Promise((resolve) => server.once('listening', resolve));
  webProc = await startWebServer();

  // Verify PWA manifest, icons, and service worker over real HTTP
  const manifestRes = await fetch(`${webUrl}/manifest.webmanifest`);
  assert.equal(manifestRes.status, 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/driver');
  for (const icon of manifest.icons) {
    const iconRes = await fetch(`${webUrl}${icon.src}`);
    assert.equal(iconRes.status, 200, `PWA icon missing: ${icon.src}`);
  }
  const swRes = await fetch(`${webUrl}/sw.js`);
  assert.equal(swRes.status, 200);
  console.log('PASS PWA manifest, 192/512 icons, and /sw.js served cleanly');

  const loginRes = await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: driverEmail, password }),
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await context.addInitScript(
    ({ tok, usr, slug }) => {
      window.localStorage.setItem('vectra_token', tok);
      window.localStorage.setItem('vectra_user', JSON.stringify(usr));
      window.localStorage.setItem('vectra_last_workspace', slug);
      window.localStorage.setItem('theme', 'light');
    },
    { tok: loginBody.token, usr: loginBody.user, slug: ws.slug },
  );

  const page = await context.newPage();
  const pageErrors = [];
  const serverErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  // 1. Navigate via PWA start_url (/driver) and confirm redirect into /w/<slug>/driver
  await page.goto(`${webUrl}/driver`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(new RegExp(`/w/${ws.slug}/driver`), { timeout: 25_000 });
  await page.getByText('Luka Koper — Terminal 2').first().waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);

  // Check service worker registered cleanly
  const swRegistered = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return Boolean(reg);
  });
  assert.equal(swRegistered, true, 'Service Worker must register at scope /');
  console.log('PASS /driver PWA start_url redirect & Service Worker registration');

  // 2. Mobile 390px Light UI audit + screenshot (top + scrolled timeline)
  await auditLayout(page, 'Driver PWA [390px light]', true);
  await saveShot(page, 'driver_mobile_light.png');
  await page.locator('#driver-timeline-heading').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await saveShot(page, 'driver_mobile_timeline.png');
  await page.evaluate(() => { const m = document.querySelector('main#main-content'); if (m) m.scrollTop = 0; });
  await page.waitForTimeout(100);

  // 3. Mobile 390px Dark UI audit + screenshot
  await page.evaluate(() => {
    document.documentElement.classList.add('dark');
    window.localStorage.setItem('theme', 'dark');
  });
  await page.waitForTimeout(150);
  await auditLayout(page, 'Driver PWA [390px dark]', true);
  await saveShot(page, 'driver_mobile_dark.png');

  // Back to light for narrow 360px + desktop 1280px checks
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark');
    window.localStorage.setItem('theme', 'light');
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(150);
  await auditLayout(page, 'Driver PWA [360px light]', true);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  await auditLayout(page, 'Driver PWA [1280px desktop]', false);
  await saveShot(page, 'driver_desktop_light.png');

  // Return to 390px mobile for full interactive + offline + POD E2E
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);

  // 4. OFFLINE ACTION -> QUEUE -> AUTO-SYNC E2E
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.getByRole('button', { name: 'Potrdi prihod' }).click();
  await page.getByText('Čaka sinhronizacijo').waitFor({ state: 'visible', timeout: 8_000 });
  await page.getByRole('button', { name: /Vrsta \(1\)/ }).click();
  await page.getByText('Čakalna vrsta za sinhronizacijo').waitFor({ state: 'visible', timeout: 5_000 });
  await page.waitForTimeout(300);
  await saveShot(page, 'driver_offline_queue.png');
  await page.getByRole('button', { name: 'Zapri čakalno vrsto' }).click();

  // Reconnect -> verify automatic FIFO sync to real backend DB
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByRole('button', { name: /Vrsta \(/ }).waitFor({ state: 'hidden', timeout: 15_000 });
  const syncedEvents = await db.query(
    `SELECT action FROM driver_task_events WHERE company_id = $1 AND load_id = $2`,
    [companyId, load1Id],
  );
  assert.equal(syncedEvents.rows.length, 1);
  assert.equal(syncedEvents.rows[0].action, 'arrived');
  console.log('PASS offline stop action queued in IndexedDB and auto-synced cleanly on reconnect');

  // 5. Confirm Pickup -> Spotlight advances to Delivery Stop 2
  await page.getByRole('button', { name: 'Potrdi prevzem tovora' }).click();
  await page.locator('#driver-spotlight-card').getByText('BTC Logistični center Ljubljana').waitFor({ state: 'visible', timeout: 10_000 });

  // Arrive at Delivery Stop 2 -> Primary CTA becomes POD capture
  await page.getByRole('button', { name: 'Potrdi prihod' }).click();
  await page.getByRole('button', { name: 'Zajemi POD in zaključi dostavo' }).waitFor({ state: 'visible', timeout: 10_000 });
  await page.getByRole('button', { name: 'Zajemi POD in zaključi dostavo' }).click();
  await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 5_000 });

  // Upload real PNG + draw real handwritten signature stroke on canvas
  await page.waitForTimeout(250);
  await page.locator('input[type="file"]').setInputFiles(tempPodFile);
  await page.locator('img[alt="Predogled zajete POD fotografije"]').waitFor({ state: 'visible', timeout: 5_000 });
  const canvas = page.locator('canvas[aria-label="Polje za podpis prejemnika"]');
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const box = await canvas.boundingBox();
  assert.ok(box && box.width > 100 && box.height > 50, 'Signature canvas must be visible and sized');
  await page.mouse.move(box.x + 24, box.y + box.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.32, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.68, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.82, box.y + box.height * 0.42, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Počisti podpis' }).waitFor({ state: 'visible', timeout: 5_000 });
  await page.waitForTimeout(150);
  await saveShot(page, 'driver_pod_sheet.png');

  await page.getByRole('button', { name: 'Pošlji POD in potrdi dostavo' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 12_000 });

  // Reload page and confirm persistence of delivered stops + POD document
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('2 / 3').waitFor({ state: 'visible', timeout: 15_000 });
  const podDocs = await db.query(
    `SELECT id, file_url FROM documents WHERE company_id = $1 AND document_type = 'pod'`,
    [companyId],
  );
  assert.equal(podDocs.rows.length, 1);
  console.log('PASS POD photo + signature upload persisted across full browser reload');

  // 6. Open Issue Sheet on Stop 3 (Maribor) -> screenshot -> submit failed delivery
  await page.locator('#driver-spotlight-card').getByText('Maribor Cona Tezno — Skladišče C').waitFor({ state: 'visible', timeout: 10_000 });
  await page.getByRole('button', { name: 'Težava na postanku' }).click();
  await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 5_000 });
  await page.getByRole('radio', { name: 'Zaprta rampa' }).click();
  await page.waitForTimeout(250);
  await saveShot(page, 'driver_issue_sheet.png');
  await page.getByRole('button', { name: 'Prijavi težavo dispečerju' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 10_000 });

  const exceptions = await db.query(
    `SELECT kind, severity FROM fleet_exceptions WHERE company_id = $1 AND detail->>'load_id' = $2`,
    [companyId, load2Id],
  );
  assert.equal(exceptions.rows.length, 1);
  assert.equal(exceptions.rows[0].kind, 'delivery_failed');
  console.log('PASS failed delivery issue sheet created active dispatch exception');

  assert.deepEqual(pageErrors, [], `Unhandled browser page errors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(serverErrors, [], `5xx responses observed: ${serverErrors.join(' | ')}`);
  console.log('ALL DRIVER PWA E2E & UI CHECKS PASSED');
} finally {
  if (browser) await browser.close().catch(() => undefined);
  if (webProc) webProc.kill('SIGKILL');
  if (server) await new Promise((resolve) => server.close(() => resolve()));
  try { unlinkSync(tempPodFile); } catch { /* ignore */ }
  const { rows } = await db.query(`SELECT file_url FROM documents WHERE company_id = $1`, [companyId]).catch(() => ({ rows: [] }));
  for (const row of rows) {
    try { unlinkSync(path.join(root, 'uploads', path.basename(row.file_url))); } catch { /* ignore */ }
  }
  await db.query(`DELETE FROM companies WHERE id = $1`, [companyId]).catch(() => undefined);
  await db.end().catch(() => undefined);
}
