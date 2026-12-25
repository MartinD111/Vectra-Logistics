#!/usr/bin/env node
/**
 * Isolated authenticated Playwright accessibility, keyboard, and mobile audit
 * against real Express API + Workspaces Next.js server + PostgreSQL `vectra_test`.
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
  throw new Error('Could not locate @playwright/test (set NODE_PATH or install @playwright/test)');
}
const { chromium } = loadPlaywright();
const express = apiRequire('express');

function parseArgs(argv) {
  const opts = { apiPort: 8088, webUrl: 'http://127.0.0.1:3013', startServer: false };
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
assert.equal(new URL(envConfig.DATABASE_URL).pathname, '/vectra_test');
assert.equal(envConfig.NODE_ENV, 'test');
Object.assign(process.env, envConfig);

const { db } = apiRequire('./dist/core/db');
const { workspacesService } = apiRequire('./dist/domains/workspaces/workspaces.service');

const apiUrl = `http://127.0.0.1:${opts.apiPort}`;
const webOrigin = new URL(opts.webUrl).origin;
const webPort = Number(new URL(opts.webUrl).port || 3013);
const password = randomBytes(24).toString('hex');
const companyId = randomUUID();
const ownerId = randomUUID();
const email = `${ownerId}@a11y-e2e.invalid`;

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
    if (proc.exitCode !== null) throw new Error(`Web server exited (${proc.exitCode}): ${output.slice(-500)}`);
    try {
      const r = await fetch(`${opts.webUrl}/auth`, { signal: AbortSignal.timeout(1_500) });
      if (r.ok) return proc;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 350));
  }
  proc.kill('SIGKILL');
  throw new Error(`Timed out starting Web server: ${output.slice(-500)}`);
}

async function auditPage(page, routeName) {
  await page.waitForSelector('main#main-content', { state: 'visible', timeout: 15_000 });
  await page.waitForSelector('main#main-content h1', { state: 'visible', timeout: 15_000 }).catch(() => undefined);
  await page.waitForLoadState('networkidle').catch(() => undefined);

  const report = await page.evaluate(() => {
    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const mainCount = document.querySelectorAll('main').length;
    const hasMain = mainCount === 1 && !!document.querySelector('main#main-content');
    const hasHeader = !!document.querySelector('header');
    const hasNav = !!document.querySelector('nav');
    const hasSkip = !!document.querySelector('a[href="#main-content"]');
    const overflowX = document.documentElement.scrollWidth - window.innerWidth;

    const unlabeledButtons = [];
    for (const btn of document.querySelectorAll('button, a[href]')) {
      if (!isVisible(btn)) continue;
      const aria = btn.getAttribute('aria-label') || '';
      const labelledBy = btn.getAttribute('aria-labelledby');
      const title = btn.getAttribute('title') || '';
      const text = (btn.innerText || btn.textContent || '').trim();
      if (!aria.trim() && !labelledBy && !title.trim() && !text) {
        unlabeledButtons.push(btn.outerHTML.slice(0, 120));
      }
    }

    const unlabeledInputs = [];
    for (const inp of document.querySelectorAll('input:not([type="hidden"]), select, textarea')) {
      if (!isVisible(inp)) continue;
      const id = inp.getAttribute('id');
      const hasLabelFor = id ? !!document.querySelector(`label[for="${CSS.escape(id)}"]`) : false;
      const insideLabel = !!inp.closest('label');
      const aria = inp.getAttribute('aria-label') || '';
      const labelledBy = inp.getAttribute('aria-labelledby') || '';
      const placeholder = inp.getAttribute('placeholder') || '';
      if (!hasLabelFor && !insideLabel && !aria.trim() && !labelledBy.trim() && !placeholder.trim()) {
        unlabeledInputs.push(inp.outerHTML.slice(0, 120));
      }
    }

    const headings = [...document.querySelectorAll('h1, h2, h3, h4')].filter(isVisible).map(h => h.tagName);
    let skippedHeading = null;
    for (let i = 1; i < headings.length; i += 1) {
      const prev = Number(headings[i - 1].slice(1));
      const curr = Number(headings[i].slice(1));
      if (curr - prev > 1) {
        skippedHeading = `${headings[i - 1]} -> ${headings[i]}`;
        break;
      }
    }
    const imagesMissingAlt = [...document.querySelectorAll('img')]
      .filter(isVisible)
      .filter(img => !img.hasAttribute('alt'))
      .map(img => img.outerHTML.slice(0, 120));

    return {
      mainCount,
      hasMain,
      hasHeader,
      hasNav,
      hasSkip,
      overflowX,
      unlabeledButtons,
      unlabeledInputs,
      headings,
      skippedHeading,
      imagesMissingAlt,
    };
  });

  assert.equal(report.mainCount, 1, `${routeName}: expected exactly 1 <main>, found ${report.mainCount}`);
  assert.equal(report.hasMain, true, `${routeName}: missing <main id="main-content">`);
  assert.equal(report.hasHeader, true, `${routeName}: missing <header>`);
  assert.equal(report.hasNav, true, `${routeName}: missing <nav>`);
  assert.equal(report.hasSkip, true, `${routeName}: missing skip link to #main-content`);
  assert.ok(report.overflowX <= 1, `${routeName}: horizontal overflow ${report.overflowX}px`);
  assert.ok(report.headings.includes('H1'), `${routeName}: missing visible <h1> (got [${report.headings.join(',')}]) — page may have failed to load workspace`);
  assert.equal(report.skippedHeading, null, `${routeName}: heading hierarchy skip (${report.skippedHeading}) in [${report.headings.join(',')}]`);
  assert.deepEqual(report.unlabeledButtons, [], `${routeName}: unlabeled buttons/links found`);
  assert.deepEqual(report.unlabeledInputs, [], `${routeName}: unlabeled inputs found`);
  assert.deepEqual(report.imagesMissingAlt, [], `${routeName}: visible images missing alt attribute`);
  return report;
}

let server;
let webProc;
let browser;

try {
  await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'A11y Validation Co')`, [companyId]);
  const hash = await apiRequire('bcrypt').hash(password, 4);
  await db.query(
    `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
     VALUES ($1, $2, $3, $4, 'A11y', 'Tester', 'admin', TRUE)`,
    [ownerId, companyId, email, hash],
  );
  const ws = await workspacesService.createDefaultWorkspace(companyId, 'A11y Validation Co', ownerId);

  server = startApi();
  await new Promise(resolve => server.once('listening', resolve));
  if (opts.startServer) webProc = await startWebServer();

  const loginRes = await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  const token = loginBody.token;

  const projectRes = await fetch(`${apiUrl}/api/v1/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: 'A11y Project' }),
  });
  assert.equal(projectRes.status, 201);
  const { project } = await projectRes.json();

  const pageRes = await fetch(`${apiUrl}/api/v1/projects/${project.id}/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ title: 'A11y Canvas', icon: '📄' }),
  });
  assert.equal(pageRes.status, 201);
  const { page: projectPage } = await pageRes.json();

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // Route baked NEXT_PUBLIC_API_URL (localhost:8080) to the isolated vectra_test Express API
  await context.route('http://localhost:8080/**', (route) => {
    const reqUrl = route.request().url();
    const targetUrl = reqUrl.replace('http://localhost:8080', apiUrl);
    return route.continue({ url: targetUrl });
  });
  await context.addInitScript(
    ({ tok, usr }) => {
      window.localStorage.setItem('vectra_token', tok);
      window.localStorage.setItem('vectra_user', JSON.stringify(usr));
    },
    { tok: token, usr: loginBody.user },
  );

  const page = await context.newPage();
  const pageErrors = [];
  const serverErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('response', res => { if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`); });

  const routes = [
    ['Settings AI', `${opts.webUrl}/w/${ws.slug}/settings?tab=ai`],
    ['CRM Clients', `${opts.webUrl}/w/${ws.slug}/clients`],
    ['Project Page', `${opts.webUrl}/w/${ws.slug}/projects/${project.id}/pages/${projectPage.id}`],
    ['Control Tower', `${opts.webUrl}/w/${ws.slug}/tower`],
    ['Driver PWA', `${opts.webUrl}/w/${ws.slug}/driver`],
  ];

  // Desktop 1280px light + dark audit
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(t => window.localStorage.setItem('theme', t), theme);
    for (const [name, url] of routes) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      const rep = await auditPage(page, `${name} [desktop ${theme}]`);
      console.log(`PASS a11y ${name} [desktop ${theme}] headings=${rep.headings.join(',')}`);
    }
  }

  // Keyboard interactions on Project Page: Tab to skip link + Ctrl+K Command Palette + Escape
  await page.goto(routes[2][1], { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main#main-content', { state: 'visible' });
  await page.keyboard.press('Tab');
  const firstFocusedHref = await page.evaluate(() => document.activeElement?.getAttribute('href'));
  assert.equal(firstFocusedHref, '#main-content', 'First Tab stop must reach #main-content skip link');

  await page.keyboard.press('Control+k');
  const dialog = page.locator('[role="dialog"]').first();
  if (await dialog.isVisible().catch(() => false)) {
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 5_000 });
    console.log('PASS keyboard Ctrl+K dialog opens & Escape closes');
  }

  // Mobile 390x844 light + dark + MoreSheet keyboard/Escape check
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['light', 'dark']) {
    await page.evaluate(t => {
      window.localStorage.setItem('theme', t);
      document.documentElement.classList.toggle('dark', t === 'dark');
    }, theme);
    for (const [name, url] of routes) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await auditPage(page, `${name} [mobile-390 ${theme}]`);
      // Verify mobile dock visibility & zero cramped touch targets (< 40px)
      const mobileButtons = await page.evaluate(() => {
        const nav = document.querySelector('nav.shell-mobile-dock');
        if (!nav) return [];
        return [...nav.querySelectorAll('a, button')].map(el => {
          const r = el.getBoundingClientRect();
          return { label: el.textContent?.trim() || '', w: r.width, h: r.height };
        });
      });
      assert.ok(mobileButtons.length >= 2, `${name} [mobile-390 ${theme}]: MobileDock links missing`);
      for (const btn of mobileButtons) {
        assert.ok(btn.w >= 40 && btn.h >= 40, `MobileDock target "${btn.label}" too small: ${btn.w}x${btn.h}`);
      }
      console.log(`PASS a11y + mobile dock ${name} [390px ${theme}]`);
    }
  }

  // Mobile overflow More sheet open -> Escape closes cleanly
  const moreBtn = page.locator('nav.shell-mobile-dock button[aria-haspopup="dialog"]');
  if (await moreBtn.isVisible().catch(() => false)) {
    await moreBtn.click();
    const sheet = page.locator('[role="dialog"]').first();
    await sheet.waitFor({ state: 'visible', timeout: 5_000 });
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden', timeout: 5_000 });
    console.log('PASS mobile MoreSheet dialog opens & Escape closes');
  }

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(serverErrors, [], `Server 5xx errors: ${serverErrors.join('; ')}`);
  console.log('ALL AUTOMATED ACCESSIBILITY, KEYBOARD & MOBILE AUDIT CHECKS PASSED');
} finally {
  await browser?.close().catch(() => undefined);
  webProc?.kill('SIGTERM');
  if (server) await new Promise(resolve => server.close(resolve));
  await db.query('DELETE FROM workspaces WHERE company_id = $1', [companyId]).catch(() => undefined);
  await db.query('DELETE FROM projects WHERE company_id = $1', [companyId]).catch(() => undefined);
  await db.query('DELETE FROM users WHERE id = $1', [ownerId]).catch(() => undefined);
  await db.query('DELETE FROM companies WHERE id = $1', [companyId]).catch(() => undefined);
  await db.end().catch(() => undefined);
}
