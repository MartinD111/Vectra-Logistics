// Disposable component fixture: real component, React, compiled app CSS and calculator.
// Hook/auth seam is controlled; this is not authenticated product/operator acceptance.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import ts from 'typescript';

const root = process.cwd(), require = createRequire(path.join(root, 'apps/api/package.json'));
const { spotQuoteService } = require('./dist/domains/fleet/spotQuote.service');
const browser = process.env.VECTRA_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
assert.ok(existsSync(browser));
const componentPath = 'apps/workspaces/src/components/projectPage/';
const compile = (name) => ts.transpileModule(readFileSync(componentPath + name, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const cssDir = 'apps/workspaces/.next/static/css';
const css = readdirSync(cssDir).filter(name => name.endsWith('.css')).map(name => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');
const bundle = `(() => {
  const cache = {}, modules = {
    './spotQuoteForm': (module, exports, require) => { ${compile('spotQuoteForm.ts')} },
    './SpotQuoteBlock': (module, exports, require) => { ${compile('SpotQuoteBlock.tsx')} }
  };
  function useSpotQuote() {
    const [isPending, setPending] = React.useState(false);
    const reset = React.useCallback(() => setPending(false), []);
    return { isPending, reset, mutate: (input, callbacks) => {
      window.fixtureCalls = (window.fixtureCalls || 0) + 1; setPending(true);
      const delay = window.fixtureDelay || 0, fail = !!window.fixtureFail;
      window.fixtureDelay = 0; window.fixtureFail = false;
      fetch('/quote?delay=' + delay + '&fail=' + fail, { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(input) })
        .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); return body.quote; })
        .then(callbacks.onSuccess, callbacks.onError).finally(() => setPending(false));
    } };
  }
  function require(name) {
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return { jsx: (type, props, key) => React.createElement(type, {...props, key}), jsxs: (type, props, key) => React.createElement(type, {...props, key}) };
    if (name === 'lucide-react') return { Calculator: () => null, Loader2: () => null };
    if (name === '@/lib/hooks/useFleet') return { useSpotQuote, useQuoteCities: () => ({data: ${JSON.stringify(spotQuoteService.listCities())}}) };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: {id:'fixture-user', company_id:'fixture-company'} }) };
    if (!cache[name]) { const module = { exports: {} }; modules[name](module, module.exports, require); cache[name] = module.exports; }
    return cache[name];
  }
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(require('./SpotQuoteBlock').SpotQuoteView,
    { block: {id:'fixture',kind:'spot-quote',span:'half',defaultMarginPct:20} }));
})();`;
const exercise = `
(async () => {
  const check = (value, message) => { if (!value) throw new Error(message); };
  const wait = async (predicate) => { for (let i=0;i<500;i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve,10)); } throw new Error('Timed out'); };
  const field = label => Array.from(document.querySelectorAll('label')).find(node => node.textContent === label)?.control;
  const change = (label,value) => { const node=field(label); check(node,'Missing field: '+label); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value); node.dispatchEvent(new Event('input',{bubbles:true})); };
  const submit = () => document.querySelector('form').requestSubmit();
  try {
    await wait(() => field('Origin'));
    document.querySelector('summary').click();
    check(document.querySelector('details').open,'Native assumptions disclosure');
    for (const label of document.querySelectorAll('label')) check(!!label.control,'Associated label');
    for (const [label,value] of Object.entries({'Road distance (km)':'1000','Paid driver days':'2','Consumption (L/100km)':'30','Fuel (€/L)':'1.5','Tolls (€/km)':'0.2','Driver (€/day)':'250','Overhead (€/km)':'0.1'})) change(label,value);
    await new Promise(resolve=>setTimeout(resolve,20)); submit();
    await wait(()=>document.querySelector('[role=status]'));
    check(document.body.textContent.includes('16.67%'),'Achieved margin');
    check(document.body.textContent.includes('Reference price date: unknown'),'Honest source date');
    const firstCalls=window.fixtureCalls;
    change('Road distance (km)','-1'); await new Promise(resolve=>setTimeout(resolve,20)); submit();
    await wait(()=>document.querySelector('[role=alert]'));
    check(!document.querySelector('[role=status]'),'Edited result hidden');
    check(window.fixtureCalls===firstCalls,'Invalid input did not request');
    change('Road distance (km)','1000'); await new Promise(resolve=>setTimeout(resolve,20));
    window.fixtureFail=true; submit(); await wait(()=>document.querySelector('[role=alert]'));
    check(field('Fuel (€/L)').value==='1.5','Failure kept cost input');
    await wait(()=>!document.querySelector('button[type=submit]').disabled);
    window.fixtureDelay=150; submit();
    await wait(()=>document.querySelector('button[type=submit]').disabled);
    change('Destination','Vienna');
    await wait(()=>!document.querySelector('button[type=submit]').disabled);
    check(!document.querySelector('[role=status]'),'Late result suppressed');
    submit(); await wait(()=>document.querySelector('[role=status]'));
    check(document.querySelector('[role=status]').textContent.includes('Vienna'),'Retry result identifies current route');
    check(document.documentElement.scrollWidth<=window.innerWidth,'No horizontal page overflow');
    const result={passed:true,width:window.innerWidth,calls:window.fixtureCalls,checks:8};
    document.getElementById('verification-output').textContent=JSON.stringify(result); parent.postMessage(result,location.origin);
  } catch(error) { const result={passed:false,error:error.message,width:window.innerWidth}; document.getElementById('verification-output').textContent=JSON.stringify(result); parent.postMessage(result,location.origin); }
})();`;
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}
@font-face{font-family:FixtureGeist;src:url('/geist.woff2')} :root{--font-geist-sans:FixtureGeist,Arial,sans-serif}</style></head>
<body class="workspace-app"><main style="max-width:720px;margin:16px auto;padding:0 12px"><div id="root"></div></main><pre id="verification-output" hidden></pre>
<script src="/react.js"></script><script src="/react-dom.js"></script><script src="/component.js"></script><script src="/exercise.js"></script></body></html>`;
const server = createServer(async (request,response) => {
  const url = new URL(request.url,'http://localhost');
  if(url.pathname==='/geist.woff2') {
    response.writeHead(200,{'content-type':'font/woff2'});response.end(readFileSync('node_modules/geist/dist/fonts/geist-sans/Geist-Regular.woff2'));return;
  }
  if(url.pathname==='/frame') {
    const width=Number(url.searchParams.get('width'));
    assert.ok([360,1280].includes(width));
    response.writeHead(200,{'content-type':'text/html; charset=utf-8'});
    // Windows Chromium enforces a minimum outer window width. An actual iframe
    // viewport gives exact CSS media-query dimensions instead of a false 360px claim.
    response.end(`<!doctype html><html><body style="margin:0;background:#f5f7f8"><iframe id="fixture" title="SPOT component fixture" src="/" style="display:block;width:${width}px;height:3000px;border:0;margin:auto"></iframe><pre id="verification-output" hidden></pre><script>addEventListener('message',event=>{if(event.source===document.getElementById('fixture').contentWindow&&event.origin===location.origin)document.getElementById('verification-output').textContent=JSON.stringify(event.data)});</script></body></html>`);
    return;
  }
  if(url.pathname==='/quote') {
    try {
      const chunks=[];for await(const chunk of request) chunks.push(chunk);
      await new Promise(resolve=>setTimeout(resolve,Number(url.searchParams.get('delay'))||0));
      if(url.searchParams.get('fail')==='true') throw new Error('Temporary fixture failure');
      const quote=spotQuoteService.calculate(JSON.parse(Buffer.concat(chunks).toString()));
      response.writeHead(200,{'content-type':'application/json'});response.end(JSON.stringify({quote}));
    } catch(error) {response.writeHead(400,{'content-type':'application/json'});response.end(JSON.stringify({error:error.message}));}
    return;
  }
  const resources={'/react.js':readFileSync('node_modules/react/umd/react.development.js'),'/react-dom.js':readFileSync('node_modules/react-dom/umd/react-dom.development.js'),'/component.js':bundle,'/exercise.js':exercise};
  response.writeHead(200,{'content-type':url.pathname==='/'?'text/html; charset=utf-8':'application/javascript; charset=utf-8'});
  response.end(resources[url.pathname]??html);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try {
  for(const width of [360,1280]) {
    const directory=mkdtempSync(path.join(tmpdir(),'vectra-spot-browser-'));
    try {
      const args=['--headless=new','--disable-gpu','--no-first-run',`--user-data-dir=${directory}`,
        `--window-size=${Math.max(520,width+32)},1900`,'--force-device-scale-factor=1','--virtual-time-budget=12000','--dump-dom',
        `--screenshot=${path.resolve('.planning/phases/104-real-integrations-matching-contract/104-spot-'+width+'.png')}`,
        'http://127.0.0.1:'+server.address().port+'/frame?width='+width];
      const child=spawn(browser,args,{windowsHide:true});let stdout='',stderr='';
      child.stdout.on('data',chunk=>stdout+=chunk);child.stderr.on('data',chunk=>stderr+=chunk);
      const timer=setTimeout(()=>child.kill(),45000);
      const status=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});clearTimeout(timer);
      assert.equal(status,0,stderr.slice(-500));
      const match=stdout.match(/<pre id="verification-output" hidden="">(.*?)<\/pre>/s);
      assert.ok(match,'No browser result');const result=JSON.parse(match[1]);assert.equal(result.passed,true,JSON.stringify(result));
      assert.equal(result.width,width,'Requested viewport was not honored');console.log(JSON.stringify(result));
    } finally {
      assert.equal(path.dirname(path.resolve(directory)),path.resolve(tmpdir()));assert.ok(path.basename(directory).startsWith('vectra-spot-browser-'));
      rmSync(directory,{recursive:true,force:true,maxRetries:3,retryDelay:300});
    }
  }
} finally { await new Promise(resolve=>server.close(resolve)); }
