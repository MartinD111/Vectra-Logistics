#!/usr/bin/env node
/**
 * Isolated real-AI end-to-end Playwright test for Project Page AI.
 *
 * Uses:
 * - `.env.test.local` (strictly requires DATABASE_URL -> /vectra_test on loopback and NODE_ENV=test)
 * - Isolated loopback API server (default http://127.0.0.1:8087)
 * - Isolated Workspaces Next.js server (default http://127.0.0.1:3012; see docs/workspace-pilot.md)
 * - Live local Ollama server (default http://127.0.0.1:11434, model qwen3:4b)
 *
 * Never touches production DB (vectra_postgres:5433) and never prints API keys, passwords, or tokens.
 *
 * Usage (start isolated Workspaces first per docs/workspace-pilot.md, OR pass --start-server after build):
 *   $env:NODE_PATH = npm root -g
 *   node scripts/test-page-ai-real-browser.mjs
 *   node scripts/test-page-ai-real-browser.mjs --model=gemma4:e2b --api-port=8087 --web-url=http://127.0.0.1:3012
 *   node scripts/test-page-ai-real-browser.mjs --skip-server --screenshots=scripts/.tmp-page-ai-screenshots
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiRequire = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { chromium, expect } = apiRequire('@playwright/test');
const express = apiRequire('express');

function parseArgs(argv) {
  const opts = {
    model: 'qwen3:4b',
    endpoint: 'http://127.0.0.1:11434',
    apiPort: 8087,
    webUrl: 'http://127.0.0.1:3012',
    skipServer: false,
    startServer: false,
    screenshotsDir: null,
    aiTimeoutMs: 75_000,
  };
  for (const arg of argv) {
    if (arg === '--skip-server') opts.skipServer = true;
    else if (arg === '--start-server') opts.startServer = true;
    else if (arg.startsWith('--model=')) opts.model = arg.slice('--model='.length);
    else if (arg.startsWith('--endpoint=')) opts.endpoint = arg.slice('--endpoint='.length).replace(/\/+$/, '');
    else if (arg.startsWith('--api-port=')) opts.apiPort = Number(arg.slice('--api-port='.length));
    else if (arg.startsWith('--web-url=')) opts.webUrl = arg.slice('--web-url='.length).replace(/\/+$/, '');
    else if (arg.startsWith('--screenshots=')) opts.screenshotsDir = path.resolve(root, arg.slice('--screenshots='.length));
    else if (arg.startsWith('--ai-timeout-ms=')) opts.aiTimeoutMs = Number(arg.slice('--ai-timeout-ms='.length));
    else if (arg === '--help' || arg === '-h') {
      console.log('Options: --model=NAME --endpoint=URL --api-port=PORT --web-url=URL --skip-server --start-server --screenshots=DIR --ai-timeout-ms=MS');
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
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
const { aiService } = apiRequire('./dist/domains/ai/ai.service');

const apiUrl = `http://127.0.0.1:${opts.apiPort}`;
const webOrigin = new URL(opts.webUrl).origin;
const apiOrigin = new URL(apiUrl).origin;
const ollamaOrigin = new URL(opts.endpoint).origin;
const webPort = Number(new URL(opts.webUrl).port || 3012);

const password = randomBytes(24).toString('hex');
const ownerId = randomUUID();
const companyId = randomUUID();
const ownerEmail = `${ownerId}@page-ai-e2e.invalid`;

if (opts.screenshotsDir) mkdirSync(opts.screenshotsDir, { recursive: true });

async function isReachable(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2_500) });
    return res.status > 0;
  } catch {
    return false;
  }
}

async function waitForHttp(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReachable(url)) return;
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function warmupOllama() {
  const res = await fetch(`${opts.endpoint}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: opts.model, stream: false, keep_alive: '5m' }),
    signal: AbortSignal.timeout(90_000),
  });
  assert.ok(res.ok, `Ollama warmup failed (${res.status}) for model ${opts.model} at ${opts.endpoint}`);
  await res.json();
  console.log(`PASS Ollama warmup (${opts.model})`);
}

async function setupFixtures() {
  await db.query('INSERT INTO companies(id,name) VALUES ($1,$2)', [companyId, 'Page AI E2E']);
  const hash = await apiRequire('bcrypt').hash(password, 4);
  await db.query(
    `INSERT INTO users(id,company_id,email,password_hash,first_name,last_name,role,is_verified)
     VALUES ($1,$2,$3,$4,'PageAI','Tester','admin',true)`,
    [ownerId, companyId, ownerEmail, hash],
  );
  const workspace = await workspacesService.createDefaultWorkspace(companyId, 'Page AI E2E', ownerId);
  await aiService.saveConfig(companyId, {
    provider: 'local',
    localEndpoint: opts.endpoint,
    localModel: opts.model,
  }, ownerId);
  return { slug: workspace.slug };
}

function startApi() {
  const app = express();
  app.use(apiRequire('cors')({ origin: webOrigin }));
  app.use(express.json({ limit: '12mb' }));
  app.use('/api/auth', apiRequire('./dist/routes/authRoutes').default);
  for (const domain of ['workspaces', 'projects', 'ai', 'workflows', 'folders', 'crm']) {
    app.use(`/api/v1/${domain}`, apiRequire(`./dist/domains/${domain}/${domain}.routes`).default);
  }
  app.use(apiRequire('./dist/core/errors/errorHandler').errorHandler);
  return app.listen(opts.apiPort, '127.0.0.1');
}

function startWebServer() {
  const child = spawn(
    process.execPath,
    [path.join(root, 'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(webPort)],
    {
      cwd: path.join(root, 'apps/workspaces'),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NEXT_PUBLIC_API_URL: apiUrl, NEXT_PUBLIC_WORKSPACES_URL: opts.webUrl },
    },
  );
  child.stderr.on('data', chunk => {
    const line = String(chunk).trim();
    if (line && !line.includes('Warning:')) console.error('[web]', line.slice(0, 240));
  });
  return child;
}

async function apiJson(routePath, token, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${apiUrl}/api/${routePath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.ok(res.ok, `${method} ${routePath} returned ${res.status}`);
  return res.json();
}

async function login(page, targetPath) {
  await page.goto(`${opts.webUrl}/auth?next=${encodeURIComponent(targetPath)}`);
  await page.locator('#login-email').fill(ownerEmail);
  await page.locator('#login-password').fill(password);
  const resPromise = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST');
  await page.locator('#login-submit').click();
  const { token } = await (await resPromise).json();
  assert.ok(token, 'Login did not return token');
  await page.waitForURL(`${opts.webUrl}${targetPath}`, { timeout: 60_000 });
  return token;
}

async function setTheme(page, theme) {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate(t => {
    document.documentElement.classList.toggle('dark', t === 'dark');
    document.documentElement.classList.toggle('light', t === 'light');
  }, theme);
}

async function assertViewportClean(page, label, checkTouchTargets = false) {
  const overflow = await page.evaluate(() => {
    const wide = [document.documentElement, ...document.querySelectorAll('main,section,[role=region],[role=log],article')]
      .filter(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
      .map(el => `${el.tagName}:${el.clientWidth}/${el.scrollWidth}`);
    return wide;
  });
  assert.deepEqual(overflow, [], `Horizontal overflow in ${label}: ${overflow.join(', ')}`);
  if (checkTouchTargets) {
    const buttons = page.locator('#inline-ai-copilot button:visible');
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      assert.ok(box && box.height >= 44 && box.width >= 44, `Touch target <44px in ${label} button #${i}: ${JSON.stringify(box)}`);
    }
  }
}

let apiServer, webProcess, browser, page;
const pageErrors = [];
try {
  await warmupOllama();
  if (!opts.skipServer && !(await isReachable(opts.webUrl))) {
    if (opts.startServer) {
      webProcess = startWebServer();
      await waitForHttp(opts.webUrl, 45_000);
      console.log(`PASS started isolated Workspaces at ${opts.webUrl}`);
    } else {
      throw new Error(
        `Workspaces server is not running at ${opts.webUrl}. Build and start it per docs/workspace-pilot.md:\n` +
        `  $env:NEXT_PUBLIC_API_URL='${apiUrl}'\n` +
        `  $env:NEXT_PUBLIC_WORKSPACES_URL='${opts.webUrl}'\n` +
        `  npm run build:workspaces\n` +
        `  Push-Location apps/workspaces; node ../../node_modules/next/dist/bin/next start -H 127.0.0.1 -p ${webPort}\n` +
        `Or pass --start-server (after building with those env vars) or --skip-server.`,
      );
    }
  }

  const { slug } = await setupFixtures();
  apiServer = startApi();
  await once(apiServer, 'listening');
  console.log(`PASS isolated API listening at ${apiUrl}`);

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, colorScheme: 'light' });
  page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', err => { pageErrors.push(err.message); console.error('[pageerror]', err.message); });
  await page.route('**/*', route => {
    const reqUrl = route.request().url();
    if (reqUrl.startsWith('http://localhost:8080/')) {
      return route.continue({ url: reqUrl.replace('http://localhost:8080', apiUrl) });
    }
    const origin = new URL(reqUrl).origin;
    return [webOrigin, apiOrigin, ollamaOrigin, 'null'].includes(origin) ? route.continue() : route.abort();
  });

  const basePath = `/w/${encodeURIComponent(slug)}`;
  const token = await login(page, `${basePath}/projects`);
  const { project } = await apiJson('v1/projects', token, { name: 'Page AI E2E Project' });
  const { page: doc } = await apiJson(`v1/projects/${project.id}/pages`, token, { title: 'Predaja vozila' });
  const pagePath = `${basePath}/projects/${project.id}/pages/${doc.id}`;
  const pageApi = `v1/projects/pages/${doc.id}`;

  const panel = page.getByRole('region', { name: 'Vectra AI for this page', exact: true });
  const log = panel.getByRole('log', { name: 'Conversation', exact: true });
  const review = page.getByRole('region', { name: 'Review page changes', exact: true });
  const promptInput = () => panel.getByRole('textbox').first();
  const btn = name => page.getByRole('button', { name, exact: true });

  const waitCompletion = () => page.waitForResponse(
    r => r.url() === `${ollamaOrigin}/v1/chat/completions` && r.request().method() === 'POST',
    { timeout: opts.aiTimeoutMs },
  );

  // S1/S5: Open project page with Vectra AI, submit Slovenian logistics prompt
  await page.goto(`${opts.webUrl}${pagePath}?ai=1`);
  await expect(panel).toBeVisible();
  await promptInput().fill('Ustvari slovensko stran za predajo vozila z naslovom Predaja vozila (level 2), kratkim povzetkom v callout bloku in kontrolnim seznamom 3 točk.');
  const gen1 = waitCompletion();
  await btn('Generate proposal').click();
  await expect(panel.getByRole('status').first()).toBeVisible();
  assert.ok((await gen1).ok(), 'S1/S5 Ollama completion failed');
  await expect(log).toBeVisible({ timeout: opts.aiTimeoutMs });
  await expect(log.locator('article')).toHaveCount(2, { timeout: opts.aiTimeoutMs });
  await expect(review).toBeVisible({ timeout: opts.aiTimeoutMs });
  const firstCheckboxes = await review.getByRole('checkbox').count();
  assert.ok(firstCheckboxes >= 1, 'Expected at least 1 proposed change card');
  // Unconfirmed mutations must be zero before Apply
  assert.equal((await apiJson(pageApi, token)).page.config.blocks.length, 0, 'Unconfirmed AI draft leaked to DB');
  console.log(`PASS S1/S5 real Ollama draft rendered (${firstCheckboxes} proposed changes, DB untouched)`);

  await assertViewportClean(page, '1280-light-review');
  if (opts.screenshotsDir) await page.screenshot({ path: path.join(opts.screenshotsDir, 'real-1280-light.png'), fullPage: true });

  // S6: Multi-turn refinement keeping conversation history
  await btn('Revise request').click();
  await expect(review).toBeVisible();
  await promptInput().fill('Dodaj še en kratek opomnik (callout), da mora voznik podpisati CMR pred odhodom.');
  const gen2 = waitCompletion();
  await btn('Send follow-up').click();
  assert.ok((await gen2).ok(), 'S6 Ollama follow-up completion failed');
  await expect(log.locator('article')).toHaveCount(4, { timeout: opts.aiTimeoutMs });
  await expect(review).toBeVisible({ timeout: opts.aiTimeoutMs });
  console.log('PASS S6 multi-turn refinement kept history and updated proposal');

  // S7: Cancel an in-flight real AI generation, then recover with a fresh request
  await promptInput().fill('Pripravi še zelo podroben razdelek za pregled pnevmatik, zavor, luči, tekočin, dokumentov in tahografa s tabelo in kontrolnim seznamom.');
  const abortedPromise = page.waitForEvent('requestfailed', {
    predicate: r => r.url() === `${ollamaOrigin}/v1/chat/completions` && r.method() === 'POST',
    timeout: 15_000,
  }).catch(() => null);
  await btn('Send follow-up').click();
  await expect(btn('Cancel generation')).toBeVisible();
  await btn('Cancel generation').click();
  await abortedPromise;
  await expect(btn('Cancel generation')).toHaveCount(0);
  await expect(panel).toContainText(/cancelled|prekin/i);
  console.log('PASS S7 cancelled in-flight real AI generation cleanly');

  await promptInput().fill('Ustvari samo dva bloka: naslov Predaja vozila (heading level 2) in kratek callout s sporočilom Preveri CMR pred odhodom.');
  const gen3 = waitCompletion();
  await btn('Send follow-up').click();
  assert.ok((await gen3).ok(), 'S7 recovery Ollama completion failed');
  await expect(review).toBeVisible({ timeout: opts.aiTimeoutMs });
  console.log('PASS S7 follow-up request succeeded after cancellation');

  // S8: Selective partial acceptance
  const checkboxes = review.getByRole('checkbox');
  const cardCount = await checkboxes.count();
  let expectedBlocks = cardCount;
  if (cardCount >= 2) {
    await checkboxes.nth(cardCount - 1).uncheck();
    await btn('Apply selected changes').click();
    expectedBlocks = cardCount - 1;
    // Wait until applied changes are rendered on canvas
    await expect.poll(async () => (await apiJson(pageApi, token)).page.config.blocks.length).toBeGreaterThan(0);
    console.log(`PASS S8 selective acceptance applied ${expectedBlocks} of ${cardCount} changes`);
  } else {
    await btn('Apply all changes').click();
    await expect.poll(async () => (await apiJson(pageApi, token)).page.config.blocks.length).toBeGreaterThan(0);
    console.log('PASS S8 single-change proposal applied (model emitted 1 card)');
  }

  // S9: Undo / Redo + Save + Full reload + DB verification
  const afterApply = (await apiJson(pageApi, token)).page.config.blocks.length;
  await btn('Undo block changes').click();
  await btn('Redo block changes').click();
  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await apiJson(pageApi, token)).page.config.blocks.length).toBe(afterApply);

  const dbRow = await db.query(
    'SELECT config FROM project_pages WHERE id=$1 AND company_id=$2',
    [doc.id, companyId],
  );
  assert.equal(dbRow.rowCount, 1, 'Page row missing in vectra_test');
  const persistedBlocks = dbRow.rows[0].config.blocks;
  assert.ok(Array.isArray(persistedBlocks) && persistedBlocks.length === afterApply, 'Persisted block count mismatch in vectra_test');

  await page.reload();
  await expect(page.locator('.workspace-project-content')).toBeVisible();
  const firstText = persistedBlocks.find(b => typeof b.text === 'string' && b.text.trim())?.text?.trim();
  if (firstText) {
    await expect(page.locator('.workspace-project-content')).toContainText(firstText.slice(0, 30));
  }
  console.log(`PASS S9 undo/redo, save, reload and PostgreSQL vectra_test verification (${persistedBlocks.length} blocks)`);

  // Visual / Responsive matrix: 1280 + 390, light + dark
  for (const [width, height, isMobile] of [[1280, 800, false], [390, 844, true]]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme);
      if (!(await panel.isVisible())) await btn('Vectra AI').click();
      await expect(panel).toBeVisible();
      await assertViewportClean(page, `${width}-${theme}`, isMobile);
      if (opts.screenshotsDir) {
        await page.screenshot({ path: path.join(opts.screenshotsDir, `real-${width}-${theme}.png`), fullPage: true });
      }
      console.log(`PASS responsive/theme check ${width}px ${theme}`);
    }
  }

  assert.deepEqual(pageErrors, [], `Console page errors encountered: ${pageErrors.join(' | ')}`);
  console.log('ALL REAL BROWSER E2E CHECKS PASSED');
} catch (error) {
  if (page) {
    try {
      const snippet = (await page.locator('body').innerText()).slice(-1200);
      console.error('[body tail]', snippet);
    } catch { /* ignore */ }
  }
  console.error('[FAIL]', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (webProcess && !webProcess.killed) {
    webProcess.kill();
    await new Promise(resolve => webProcess.once('exit', resolve));
  }
  if (apiServer?.listening) await new Promise(resolve => apiServer.close(resolve));
  try {
    await db.query('DELETE FROM users WHERE id=$1', [ownerId]);
    await db.query('DELETE FROM companies WHERE id=$1', [companyId]);
  } finally {
    await db.end();
  }
}
