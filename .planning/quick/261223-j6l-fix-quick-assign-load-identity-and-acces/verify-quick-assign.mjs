// Run from the repository root with @playwright/test available (e.g. NODE_PATH).
// Real queue, drawer, form, credit UI, React and Tailwind. No live credentials or writes.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const api = createRequire(require('node:path').resolve('apps/api/package.json'));
api('ts-node').register({project:'apps/api/tsconfig.json',transpileOnly:true});
const { ActionInvokeEnvelopeSchema, ACTION_INPUT_SCHEMAS } = api('./src/domains/actions/dto/actions.dto.ts');
const { chromium, expect } = require('@playwright/test');
const read = file => readFileSync(file, 'utf8');
const src = 'apps/workspaces/src/components/';
const vx = 'packages/ui/src/vx/';
const files = {
  './DispatchToday': src+'dispatch/DispatchToday.tsx',
  '@/components/projectPage/LoadAssignmentModal': src+'projectPage/LoadAssignmentModal.tsx',
  './CreditRiskSemaphore': src+'projectPage/CreditRiskSemaphore.tsx',
  './QuickAssignSafety': src+'projectPage/QuickAssignSafety.ts',
  '@vectra/ui': vx+'VxDrawer.tsx',
};
for (const name of ['VxOverlayShell','VxIconButton','VxTooltip','VxButton']) files['./'+name] = vx+name+'.tsx';
for (const name of ['useOverlayBehavior','overlayStack','a11y/focusTrap','a11y/scrollLock','styles','cn','guards']) files['./'+name] = vx+name+'.ts';
const modules = Object.entries(files).map(([id,path]) => {
  const { outputText } = ts.transpileModule(read(path),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }});
  return JSON.stringify(id)+':(module,exports,require)=>{'+outputText+'}';
});
const config = require('tailwindcss/loadConfig')(require('node:path').resolve('apps/workspaces/tailwind.config.ts'));
const { css } = await require('postcss')([require('tailwindcss')({...config,content:Object.values(files)})])
  .process('@tailwind base; @tailwind components; @tailwind utilities;', {from:undefined});
const ids = ['f5bbfe3a-788d-4ef8-a16e-d806ebebc293','3bb5140d-c523-40aa-871f-55bfb0591a40','invalid'];
const browser = await chromium.launch();
try {
  for (const width of [360,390,768,1280,1440]) {
    const page = await browser.newPage({viewport:{width,height:width<500?640:800},hasTouch:true});
    const errors = []; page.on('pageerror',console.error);
    page.on('pageerror',error => errors.push(error.message));
    page.setDefaultTimeout(4000);
    await page.setContent('<!doctype html><html><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:read(vx+'tokens.css')+'\n'+css});
    for(const path of ['react/umd/react.development.js','react-dom/umd/react-dom.development.js','lucide-react/dist/umd/lucide-react.min.js']){
      await page.addScriptTag({content:read('node_modules/'+path)});
      await page.evaluate(()=>{window.react=window.React});
    }
    await page.evaluate(({ids,width})=>{
      if([390,1280].includes(width)) document.documentElement.classList.add('dark');
      window.calls=[]; window.refreshes=0; window.routes=[];
      window.loads=ids.map((id,i)=>({id,load_number:'LD-'+i,status:'open',credit:{blocked:false},capacity:{}}));
    },{ids,width});
    await page.addScriptTag({content:`(() => {
      const process={env:{NODE_ENV:'development'}}, modules={${modules.join(',')}};
      const client={id:'client-1',name:'LongClient'.repeat(10),country:'SI',credit_limit:5000,outstanding_balance:1000};
      const rows=[{client,risk:{tier:'green',blocked:false}},{client:{...client,id:'client-2',name:'Second'},risk:{tier:'red',blocked:true,reason:'Two overdue invoices'}}];
      const cache={
        react:React,'react-dom':ReactDOM,'lucide-react':LucideReact,
        '../i18n/VxI18nProvider':{useT:()=>({t:()=> 'Close panel'})},
        'next/navigation':{useRouter:()=>({push:path=>routes.push(path)})},
        '@/lib/hooks/useDispatchToday':{useDispatchToday:()=>({data:{loads,summary:{open:3,assigned:0,transit:0,exception:0,total:3}},refetch:()=>window.refreshes++})},
        '@/lib/hooks/useTenantWorkspace':{useCurrentWorkspace:()=>({data:{company_id:'test'}})},
        '@/lib/hooks/useControlTower':{useControlTower:()=>({})},
        '@/components/dispatch/ConsolidationHubDrawer':{ConsolidationHubDrawer:()=>null},
        '@/lib/hooks/useCrm':{useClients:()=>({data:[client]}),useClientDashboards:()=>{
          const [failed,setFailed]=React.useState(!!window.failClients);
          return {data:failed?undefined:rows,isError:failed,refetch:()=>setFailed(false)};
        }},
        '@/lib/api/actions.api':{actionsApi:{invoke:request=>new Promise(resolve=>{calls.push(request);window.finish=invocation=>resolve({invocation});})}},
      };
      function require(name){if(cache[name])return cache[name];const m={exports:{}};modules[name](m,m.exports,require);return cache[name]=m.exports;}
      ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(require('./DispatchToday').DispatchToday,{slug:'test'})));
    })();`});
    const button = name=>page.getByRole('button',{name,exact:true});
    const assign = button('Assign'), dialog = page.getByRole('dialog');
    const select = page.locator('#quick-assign-client'), submit = button('Assign Load');
    const carrier = page.locator('#carrierName');
    await assign.first().tap();
    await expect(dialog).toContainText('LD-0');
    await expect(dialog).not.toContainText('This load could not be verified');
    await expect(dialog.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(button('Cancel')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button').first()).toBeFocused();
    await select.selectOption('client-2');
    await expect(dialog).toContainText('Two overdue invoices');
    await select.selectOption('client-1');
    await page.locator('#quick-assign-amount').fill('4250');
    await expect(dialog).toContainText('Projected Credit Above Limit');
    const overflow = () => page.evaluate(()=>[document.documentElement,...document.querySelectorAll('[role=dialog],form,[data-testid=credit-risk-semaphore],[role=alert]')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.tagName));
    assert.deepEqual(await overflow(),[]);
    await submit.tap();
    await expect.poll(()=>page.evaluate(()=>calls.length)).toBe(1);
    const input=await page.evaluate(()=>calls[0].input);
    assert.deepEqual(input,{load_id:ids[0],client_id:'client-1',load_amount:4250});
    await expect(select).toBeDisabled();
    await page.locator('form').evaluate(form=>form.requestSubmit());
    assert.equal(await page.evaluate(()=>calls.length),1);
    await page.evaluate(()=>finish({status:'failed',error_code:'credit_limit_exceeded',error_text:'Credit limit exceeded',error_details:{proposed_amount:4250,credit_limit:5000}}));
    await expect(dialog.getByRole('alert')).toContainText('Credit limit exceeded');
    await expect(dialog.getByRole('alert')).toContainText('4250.00');
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(dialog.getByRole('alert')).toBeFocused();
    await expect(dialog.locator('[data-testid=credit-risk-semaphore]')).toHaveCount(0);
    assert.deepEqual(await overflow(),[]);
    await carrier.fill('Unsaved carrier');
    await page.keyboard.press('Escape');
    await expect(assign.first()).toBeFocused();
    await assign.nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toContainText('LD-1');
    assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
    await expect(carrier).toHaveValue('');
    await expect(select).toHaveValue('');
    await expect(page.locator('#quick-assign-amount')).toHaveValue('');
    await select.selectOption('client-1');
    await submit.click();
    await expect.poll(()=>page.evaluate(()=>calls.length)).toBe(2);
    assert.equal(await page.evaluate(()=>calls[1].input.load_id),ids[1]);
    await page.keyboard.press('Escape');
    await assign.nth(2).click();
    await expect(dialog).toContainText('This load could not be verified');
    await select.selectOption('client-1');
    await expect(submit).toBeDisabled();
    await page.evaluate(()=>finish({status:'succeeded'}));
    await page.waitForTimeout(1300);
    await expect(dialog).toContainText('LD-2');
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{window.failClients=true});
    await assign.first().click();
    await button('Retry loading clients').click();
    await select.selectOption('client-1');
    await carrier.fill('  Test carrier  ');
    await submit.click();
    await expect.poll(()=>page.evaluate(()=>calls.length)).toBe(3);
    await page.evaluate(()=>finish({status:'running'}));
    await expect(dialog.getByRole('alert')).toContainText('could not be confirmed');
    assert.equal(await page.evaluate(()=>window.refreshes),1);
    await submit.click();
    await expect.poll(()=>page.evaluate(()=>calls.length)).toBe(4);
    await page.evaluate(()=>finish({status:'succeeded'}));
    await expect(dialog).toContainText('Load assigned');
    await expect(dialog).toBeHidden();
    assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
    await expect(assign.first()).toBeFocused();
    assert.equal(await page.evaluate(()=>calls[2].input.carrier_name),'Test carrier');
    assert.equal(await page.evaluate(()=>routes.length),0);
    assert.equal(await page.evaluate(()=>window.refreshes),2);
    for(const request of await page.evaluate(()=>calls)){
      const envelope = ActionInvokeEnvelopeSchema.parse(request);
      assert.equal(envelope.action_kind,'action.load.assign');
      assert.deepEqual(ACTION_INPUT_SCHEMAS[envelope.action_kind].parse(envelope.input),request.input);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',width,await page.evaluate(()=>document.documentElement.className||'light'));
    await page.close();
  }
} finally { await browser.close(); }
