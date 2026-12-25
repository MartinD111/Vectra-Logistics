// Run from the repository root with @playwright/test on NODE_PATH.
// Adapted from 261224-nn1. Render the real project-page route, queue, recovery,
// header and save state. The synthetic canvas only observes the AI handoff.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const src = 'apps/workspaces/src/';
const read = file => readFileSync(file, 'utf8');
const files = { route: src + 'app/w/[slug]/projects/[id]/pages/[pageId]/page.tsx' };
for (const name of ['PageHeader', 'PageSaveStatus']) files['@/components/projectPage/' + name] = src + 'components/projectPage/' + name + '.tsx';
for (const name of ['blocks', 'saveQueue', 'draftRecovery']) files['@/lib/projectPage/' + name] = src + 'lib/projectPage/' + name + '.ts';
files['@/lib/hooks/useProjectPages'] = src + 'lib/hooks/useProjectPages.ts';
const modules = Object.entries(files).map(([id, path]) => {
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } });
  return JSON.stringify(id) + ':(module,exports,require)=>{' + outputText + '}';
});
const config = require('tailwindcss/loadConfig')(resolve('apps/workspaces/tailwind.config.ts'));
const content = Object.values(files).map(path => ({ raw: read(path), extension: 'tsx' }));
const { css } = await require('postcss')([require('tailwindcss')({ ...config, content })])
  .process(read(src + 'app/globals.css').replace(/^@import .*$/gm, ''), { from: undefined });
const scripts = ['react/umd/react.development.js', 'react-dom/umd/react-dom.development.js', 'lucide-react/dist/umd/lucide-react.min.js']
  .map(file => read('node_modules/' + file)).join('\n;window.react=window.React;\n');

const origin = 'https://page-navigation.invalid';
const params = { slug: 'Test & Co', id: 'Dispatch / EU', pageId: 'page-a' };
const project = '/w/' + encodeURIComponent(params.slug) + '/projects/' + encodeURIComponent(params.id);
const bundle = `(() => {
  const params = ${JSON.stringify(params)};
  const route = window.fixture = { identity: 'test-user:tenant', retries: 0, writes: 0, mounts: [] };
  const page = { id: params.pageId, project_id: params.id, company_id: 'tenant', title: 'Handover', config: { version: 1, blocks: [] }, header_settings: {} };
  const stale = { ...page, title: 'Private cached title' };
  const scenarios = {
    loading: { isLoading: true, isPending: true, isFetching: true },
    fetching: { data: stale, isFetching: true },
    paused: { isPending: true, isPaused: true },
    failed: { data: stale, error: { status: 503, message: 'Sensitive error' } },
    wrongProject: { data: { ...stale, project_id: 'another-project' } },
    wrongPage: { data: { ...stale, id: 'another-page' } },
    unsupported: { data: { ...stale, config: { version: 99, blocks: [] } } },
    ready: { data: page },
  };
  for (const status of [401, 403, 404]) scenarios[status] = { data: stale, error: { status } };
  const queryClient = { getQueryData: key => {
    if (key[1] !== params.pageId || key[2] !== route.identity) throw Error('Wrong page cache key');
    return route.state.data;
  } };
  const write = () => { route.writes++; throw Error('Unexpected mutation'); };
  const modules = { ${modules.join(',')} };
  const cache = {
    react: React, 'lucide-react': LucideReact, 'next/link': 'a',
    'next/navigation': { useParams: () => params, useRouter: () => ({}), useSearchParams: () => new URLSearchParams(location.search) },
    '@vectra/auth': { sessionIdentity: () => route.identity }, '@/context/AuthContext': { useAuth: () => ({ user: { company_id: 'tenant' } }) },
    '@/lib/api/projects.api': { projectsApi: { getPage: async () => ({ ...stale, company_id: 'another-tenant' }) } },
    './useSessionMutation': { useSessionMutation: () => ({ mutate: write, mutateAsync: write }) },
    '@tanstack/react-query': {
      useQueryClient: () => queryClient,
      useQuery: ({ queryKey, queryFn }) => {
        if (queryKey[0] !== 'project-page') return { data: [] };
        route.readForeignPage = queryFn;
        return { ...route.state, refetch: () => { route.retries++; route.show('fetching'); } };
      },
    },
    '@/components/shared/Breadcrumbs': () => null, '@/components/projectPage/PageTree': { PageTree: () => null },
    '@/components/projectPage/NewClientPageModal': { NewClientPageModal: () => null },
    '@/components/projectPage/LivePageCanvas': ({ projectId, pageId, aiContext }) => {
      route.mounts.push([projectId, pageId, aiContext.title, aiContext.initiallyOpen]);
      return React.createElement('textarea', { 'aria-label': 'Canvas probe', autoFocus: aiContext.initiallyOpen });
    },
  };
  function require(id) {
    if (cache[id]) return cache[id];
    if (!modules[id]) throw Error('Missing fixture module ' + id);
    const m = { exports: {} };
    modules[id](m, m.exports, require);
    return cache[id] = m.exports;
  }
  const Route = require('route').default;
  const root = ReactDOM.createRoot(document.getElementById('root'));
  route.show = state => {
    route.state = scenarios[state];
    root.render(React.createElement(React.StrictMode, null, React.createElement(Route)));
  };
  route.show('loading');
})();`;

async function verify(page) {
  const url = origin + project + '/pages/' + params.pageId;
  const show = state => page.evaluate(state => window.fixture.show(state), state);
  const back = page.getByRole('link', { name: /Back to project/ });
  const retry = page.getByRole('button', { name: 'Retry loading' });
  const alert = page.getByRole('alert');
  const canvas = page.getByLabel('Canvas probe');
  const fits = async () => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    for (const element of [back, retry]) if (await element.isVisible()) {
      const box = await element.boundingBox();
      assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= page.viewportSize().width + 1);
    }
  };

  await page.goto(url + '?ai=1');
  await expect(page.getByRole('status')).toContainText(/Loading/);
  await expect(back).toHaveAttribute('href', project);
  await page.evaluate(() => document.fonts.ready);
  await fits();
  // Exercise the real useProjectPage query function with a wrong-company response.
  await assert.rejects(page.evaluate(() => window.fixture.readForeignPage()), /Unexpected page response/);
  await page.keyboard.press('Tab');
  await expect(back).toBeFocused();
  for (const [state, expected] of [['paused', /offline/i], ['unsupported', /cannot be opened/i], ['failed', /Could not load/i]]) {
    await show(state);
    await expect(alert).toContainText(expected);
    await expect(retry).toBeEnabled();
    await expect(page.locator('body')).not.toContainText(/Private cached title|Sensitive error/);
    await fits();
  }

  await retry.press('Enter');
  await expect(retry).toBeDisabled();
  await expect(retry).toBeFocused();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.fixture.retries), 1);
  await show('failed');
  await expect(retry).toBeEnabled();
  await expect(retry).toBeFocused();
  await retry.press('Enter');
  await expect(retry).toBeDisabled();
  for (const state of [404, 401, 403, 'wrongProject', 'wrongPage']) {
    await show(state);
    await expect(alert).toContainText(/not found/i);
    await expect(back).toHaveAttribute('href', project);
    if (state === 404) await expect(back).toBeFocused();
    await expect(retry).toHaveCount(0);
    await fits();
  }
  await show('failed');
  await retry.tap();
  await expect(retry).toBeDisabled();
  assert.deepEqual(await page.evaluate(() => window.fixture.mounts), []);
  await show('ready');
  await expect(canvas).toBeFocused();
  const expected = [params.id, params.pageId, 'Handover', true];
  for (const entry of await page.evaluate(() => window.fixture.mounts)) assert.deepEqual(entry, expected);
  assert.equal(await page.evaluate(() => window.fixture.writes), 0);

  await page.goto(url);
  await show('ready');
  await expect(canvas).toBeVisible();
  assert.equal(await page.evaluate(() => window.fixture.mounts.at(-1)[3]), false);
  assert.equal(await page.evaluate(() => window.fixture.writes), 0);
}

const assets = {
  '/app.js': ['application/javascript', scripts + '\n;' + bundle],
  '/app.css': ['text/css', read('packages/ui/src/vx/tokens.css') + '\n' + css +
    '\n@font-face{font-family:Geist;font-weight:100 900;src:url(/font.woff2)}:root{--font-geist-sans:Geist}'],
  '/font.woff2': ['font/woff2', readFileSync('node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2')],
};
const browser = await chromium.launch();
try {
  for (const width of [360, 390, 768, 1280, 1440]) for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width, height: 750 }, hasTouch: true, colorScheme: theme });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const [contentType, body] = assets[url.pathname] ?? ['text/html', `<!doctype html><html class="${theme}" lang="en">
        <head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"></head>
        <body class="workspace-app"><div id="root"></div><script src="/app.js"></script></body></html>`];
      return route.fulfill({ contentType, body });
    });
    try {
      await verify(page);
      console.log('PASS', width, theme);
    } finally {
      await page.close();
      assert.deepEqual(errors, []);
    }
  }
} finally { await browser.close(); }
