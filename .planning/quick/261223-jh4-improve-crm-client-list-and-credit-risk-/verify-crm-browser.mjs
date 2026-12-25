// Run from the repository root with @playwright/test on NODE_PATH.
// This exercises the actual CRM pages, React, vx controls and compiled CSS.
// Browser requests are intercepted. Only synthetic CRM queries and Next routing are provided.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const read = file => readFileSync(file, 'utf8');
const src = 'apps/workspaces/src/';
const ui = 'packages/ui/src/';
const routes = src + 'app/w/[slug]/clients/';
const files = {
  list: routes + 'page.tsx',
  detail: routes + '[clientId]/page.tsx',
  '../i18n/VxI18nProvider': ui + 'i18n/VxI18nProvider.tsx',
  './translate': ui + 'i18n/translate.ts',
  './en': ui + 'i18n/en/index.ts',
};
for (const name of ['ClientsWorkspace','ClientRiskDrawer','ClientEvidence','ClientRiskStatus']) {
  files['./'+name] = src + 'components/crm/' + name + '.tsx';
}
for (const name of ['common','a11y','auth','launch','risk','shell','status','fleet','programs']) {
  files['./'+name] = ui+'i18n/en/'+name+'.ts';
}
for (const name of ['VxDrawer','VxSheet','VxSearchInput','VxEmptyState','VxKpiTile','VxTabs','VxBadge',
  'VxSkeleton','VxOverlayShell','VxIconButton','VxTooltip','VxButton','fieldShared']) {
  files['./'+name] = ui+'vx/'+name+'.tsx';
}
for (const name of ['useOverlayBehavior','overlayStack','a11y/focusTrap','a11y/scrollLock','a11y/roving','styles','cn','guards']) {
  files['./'+name] = ui+'vx/'+name+'.ts';
}

const modules = Object.entries(files).map(([id,path]) => {
  const { outputText } = ts.transpileModule(read(path),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }});
  return JSON.stringify(id)+':(module,exports,require)=>{'+outputText+'}';
});
const config = require('tailwindcss/loadConfig')(resolve('apps/workspaces/tailwind.config.ts'));
const content = Object.values(files).map(path=>({raw:read(path),extension:'tsx'}));
const { css } = await require('postcss')([require('tailwindcss')({...config,content})])
  .process(read(src+'app/globals.css').replace(/^@import .*$/gm,''),{from:undefined});
const fonts = {
  '/geist.woff2': readFileSync('node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2'),
  '/mono.woff2': readFileSync('node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2'),
};
const fontStyles = `
  @font-face { font-family: Geist; font-weight: 100 900; src: url(/geist.woff2); }
  @font-face { font-family: GeistMono; font-weight: 100 900; src: url(/mono.woff2); }
  :root { --font-geist-sans: Geist; --font-geist-mono: GeistMono; }
`;
const scripts = [
  'react/umd/react.development.js','react-dom/umd/react-dom.development.js','lucide-react/dist/umd/lucide-react.min.js',
].map(path=>read('node_modules/'+path)).join('\n;window.react=window.React;\n');

const origin = 'https://crm-fixture.invalid';
const slug = 'Test & Co';
const listPath = '/w/'+encodeURIComponent(slug)+'/clients';
const name = 'Adria'+'Logistics'.repeat(12);
const reason = 'Two overdue invoices';
const subject = 'Shipment-'+'x'.repeat(110);
const loadNumber = 'LD-'+'0123456789'.repeat(10);
const stamp = '2026-03-15T12:00:00Z';
const values = { name, reason, subject, loadNumber, stamp };
const bundle = `(() => {
  const process={env:{NODE_ENV:'development'}}, modules={${modules.join(',')}};
  const {name,reason,subject,loadNumber,stamp}=${JSON.stringify(values)};
  const [, ,slug,,clientId]=location.pathname.split('/').map(decodeURIComponent);
  const clients=[
    ['green','Zebra','No overdue invoices'],
    ['unavailable','Unknown','Credit details not available'],
    ['red',name,reason],
    ['amber','Bumble','Credit usage at 85%'],
  ].map(([tier,clientName,reason])=>({
    client:{id:tier,name:clientName,country:'SI',vat_id:'SI-'+tier,email:tier+'@example.invalid',
      responsible_employee_id:'employee-'+'z'.repeat(55),credit_limit:9900000.88,outstanding_balance:9876543.21},
    risk:{tier,blocked:tier==='red',reason,has_overdue_invoices:tier==='red',overdue_invoice_count:tier==='red'?2:0},
    metrics:{last_email_at:tier==='red'?stamp:null,dso_days:null,open_load_count:tier==='red'?1:0},
  }));
  function query(data, fail) {
    const [isError,retry]=React.useState(fail);
    return {data:isError?undefined:data,isError,isLoading:false,refetch:()=>retry(false)};
  }
  const hooks={
    useClientDashboards:()=>query(clients,true),
    useClientDashboard:id=>query(clients.find(row=>row.client.id===id),false),
    useClientEmails:id=>query({
      emails:id==='red'?[{id:'mail',subject,received_at:stamp,synced_at:stamp,body_preview:'Preview '+'Y'.repeat(200),
        sender_email:'sender@example.invalid',recipient_emails:['R'.repeat(64)+'@example.invalid']}]:[],
      source:{status:'connected',message:'Test mailbox',last_sync_at:stamp},
    },id==='red'&&!clientId),
    useClientLoads:id=>query({
      open_count:id==='red'?1:0, loads:id==='red'?[{id:'load',collection_id:'C'.repeat(90),load_number:loadNumber,
        status:'open',agreed_rate:123456.78,updated_at:stamp}]:[],
    },id==='red'&&!clientId),
  };
  const cache={
    react:React,'react-dom':ReactDOM,'lucide-react':LucideReact,
    'next/navigation':{useParams:()=>({clientId,slug})},'next/link':'a','@/lib/hooks/useCrm':hooks,
  };
  function require(id) {
    const key=id.replace('@/components/crm/','./');
    if (cache[key]) return cache[key];
    if (!modules[key]) throw Error('Fixture dependency missing: '+key);
    const m={exports:{}};
    modules[key](m,m.exports,require);
    return cache[key]=m.exports;
  }
  cache['@vectra/ui']=Object.assign({},...['VxDrawer','VxSheet','VxEmptyState','VxTabs','VxKpiTile','VxSearchInput','VxButton'].map(key=>require('./'+key)));
  const Page=require(clientId?'detail':'list').default;
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(Page,{params:{slug}})));
})();`;

// Detect horizontal scrolling inside the overlay as well as the document.
// Text ellipsis, search inputs and visually hidden labels are intentionally excluded.
async function assertFits(page, phase) {
  const wide = await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('main, main li, [role=dialog], [role=dialog] > div, [role=tabpanel], [role=tablist], button[aria-haspopup=dialog]')]
    .filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1)
    .map(el=>[el.tagName,el.getAttribute('role'),el.clientWidth,el.scrollWidth]));
  assert.deepEqual(wide,[],phase+' horizontal overflow: '+JSON.stringify(wide));
}

async function touchTarget(locator) {
  // Measure the settled target. Mid-animation transforms can produce fractional heights.
  await locator.evaluate(async el => {
    const panel = el.closest('[role=dialog]');
    if (panel) await Promise.all(panel.getAnimations().map(animation => animation.finished));
  });
  const size = await locator.boundingBox();
  assert.ok(size && size.width >= 44 && size.height >= 44, locator+' too small: '+JSON.stringify(size));
}

async function verify(context) {
  const page = await context.newPage();
  const byButton = label=>page.getByRole('button',{name:label,exact:true});
  await page.goto(origin+listPath);
  await byButton('Try again').click();
  const list = page.getByRole('list',{name:'Clients',exact:true});
  const reviews = list.getByRole('listitem');
  await expect(reviews).toHaveCount(4);
  await page.evaluate(async () => { await document.fonts.ready; });
  assert.equal(await page.evaluate(()=>document.fonts.check('16px Geist')),true);
  await expect(reviews.first()).toContainText(reason);
  await expect(reviews.first()).toContainText(/9,876,543\.21/);
  await expect(reviews.nth(1)).toContainText('Warning');
  await expect(reviews.nth(2)).toContainText('Unavailable');
  await expect(reviews.nth(3)).toContainText('Low risk');
  await assertFits(page,'list');
  const search = page.getByRole('searchbox',{name:'Search clients'});
  const risk = page.getByRole('combobox',{name:'Credit risk'});
  const activity = page.getByRole('combobox',{name:'Email activity'});
  for (const control of [search,risk,activity]) await touchTarget(control);
  await risk.selectOption('unavailable');
  await expect(reviews).toHaveCount(1);
  await expect(reviews.first()).toContainText('Unknown');
  await activity.selectOption('with-email');
  await expect(page.getByText('No clients match these filters')).toBeVisible();
  await byButton('Clear filters').tap();
  await expect(reviews).toHaveCount(4);
  await expect(search).toBeFocused();
  await search.fill('RED@example.invalid');
  await expect(reviews).toHaveCount(1);
  await search.press('Escape');
  await expect(reviews).toHaveCount(4);

  const first = list.getByRole('button',{name:/^Review Adria/});
  await expect(first).toHaveAccessibleDescription(/Blocked.*Two overdue invoices/);
  await touchTarget(first);
  await first.press('Enter');
  const dialog = page.getByRole('dialog');
  const tab = label=>dialog.getByRole('tab',{name:label,exact:true});
  const close = dialog.getByRole('button',{name:/^Close/});
  await expect(dialog).toHaveAccessibleName(name);
  await expect(dialog).toHaveAttribute('aria-modal','true');
  await expect(close).toBeFocused();
  for (const control of [close,tab('Overview'),tab('Emails'),tab('Loads')]) await touchTarget(control);
  await expect(dialog).toContainText(reason);
  await expect(dialog).toContainText(/9,876,543\.21/);
  await assertFits(page,'overview');
  const detail = dialog.getByRole('link',{name:/Open full page/});
  await expect(detail).toHaveAttribute('href',listPath+'/red');
  await expect(detail).toHaveAttribute('target','_blank');
  await expect(detail).toHaveAttribute('rel',/noopener/);
  await page.keyboard.press('Shift+Tab');
  await expect(detail).toBeFocused();
  await expect(close).toBeInViewport({ratio:0.99});
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(tab('Overview')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('tabpanel',{name:'Overview'})).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowRight');
  await expect(tab('Emails')).toBeFocused();
  await expect(tab('Emails')).toHaveAttribute('aria-selected','true');
  await expect(dialog.getByRole('alert')).toContainText('Email evidence could not load');
  await dialog.getByRole('button',{name:'Try again'}).tap();
  await expect(dialog).toContainText(subject);
  await assertFits(page,'email evidence');
  await detail.scrollIntoViewIfNeeded();
  await expect(close).toBeInViewport({ratio:0.99});
  await close.click({trial:true});
  await tab('Loads').tap();
  await expect(dialog.getByRole('alert')).toContainText('Load evidence could not load');
  await dialog.getByRole('button',{name:'Try again'}).click();
  await expect(dialog).toContainText(loadNumber);
  await expect(dialog).toContainText(/123,456\.78/);
  await assertFits(page,'load evidence');
  await page.keyboard.press('Escape');
  await expect(first).toBeFocused();
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'');

  await list.getByRole('button',{name:/^Review Unknown/}).tap();
  await expect(tab('Overview')).toHaveAttribute('aria-selected','true');
  await expect(dialog).toContainText('Credit details not available');
  await tab('Emails').tap();
  await expect(dialog).toContainText('No synced sent mail');
  await tab('Loads').tap();
  await expect(dialog).toContainText('No linked loads');
  await close.tap();
  await expect(dialog).toBeHidden();

  // The card's non-button cells should still be part of the touch target.
  await reviews.first().tap({position:{x:12,y:12}});
  const [full] = await Promise.all([page.waitForEvent('popup'),detail.click()]);
  await expect(full.getByRole('heading',{name,level:1})).toBeVisible();
  assert.equal(await full.evaluate(()=>window.opener===null),true);
  await expect(full.getByRole('link',{name:/Back to clients/})).toHaveAttribute('href',listPath);
  const main = full.getByRole('main');
  for (const text of [reason,subject,loadNumber,/9,876,543\.21/,/123,456\.78/]) await expect(main).toContainText(text);
  await assertFits(full,'full page');
}

const browser=await chromium.launch();
try {
  for (const width of [360,390,768,1280,1440]) {
    for (const theme of ['light','dark']) {
      const context=await browser.newContext({viewport:{width,height:width<500?640:800},hasTouch:true,locale:'en-US',colorScheme:theme});
      try {
        const errors=[];
        context.on('page',page=>page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)}));
        context.setDefaultTimeout(4500);
        await context.route('**/*',route=>{
          const url=new URL(route.request().url());
          if (url.origin!==origin) return route.abort();
          if (Object.hasOwn(fonts,url.pathname)) return route.fulfill({contentType:'font/woff2',body:fonts[url.pathname]});
          if (url.pathname==='/app.js') return route.fulfill({contentType:'application/javascript',body:scripts+'\n;'+bundle});
          if (url.pathname==='/app.css') return route.fulfill({contentType:'text/css',body:fontStyles+read(ui+'vx/tokens.css')+'\n'+css});
          return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="en" class="${theme}"><head>
            <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <link rel="stylesheet" href="/app.css"></head><body class="workspace-app"><div id="root"></div>
            <script src="/app.js"></script></body></html>`});
        });
        await verify(context);
        assert.deepEqual(errors,[]);
        console.log('PASS',width,theme);
      } finally { await context.close(); }
    }
  }
} finally { await browser.close(); }

