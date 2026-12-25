// Actual project-page route, PageHeader, queue/recovery and CSS; synthetic
// authenticated identity, API/cache and canvas editor. No backend requests.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
const require=createRequire(import.meta.url), {chromium,expect}=require('@playwright/test');
const read=file=>readFileSync(file,'utf8'),src='apps/workspaces/src/';
const output='.planning/quick/261224-nn1-improve-page-save-failure-and-draft-reco/';
const files={route:src+'app/w/[slug]/projects/[id]/pages/[pageId]/page.tsx',
  '@/components/projectPage/PageHeader':src+'components/projectPage/PageHeader.tsx',
  quote:src+'components/projectPage/QuoteBlock.tsx',
  '@/lib/projectPage/blocks':src+'lib/projectPage/blocks.ts',
  '@/lib/projectPage/saveQueue':src+'lib/projectPage/saveQueue.ts',
  '@/lib/projectPage/draftRecovery':src+'lib/projectPage/draftRecovery.ts'};
const status=src+'components/projectPage/PageSaveStatus.tsx';
if(existsSync(status))files['@/components/projectPage/PageSaveStatus']=status;
const modules=Object.entries(files).map(([id,path])=>JSON.stringify(id)+':(module,exports,require)=>{'+ts.transpileModule(read(path),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
}).outputText+'}');
const config=require('tailwindcss/loadConfig')(resolve('apps/workspaces/tailwind.config.ts'));
const {css}=await require('postcss')([require('tailwindcss')({...config,content:Object.values(files).map(file=>({raw:read(file),extension:'tsx'}))})])
  .process(read(src+'app/globals.css').replace(/^@import .*$/gm,''),{from:undefined});
const font=readFileSync('node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2');
const scripts=['react/umd/react.development.js','react-dom/umd/react-dom.development.js','lucide-react/dist/umd/lucide-react.min.js']
  .map(file=>read('node_modules/'+file)).join('\n;window.react=window.React;\n');
const bundle=`(()=>{
  const modules={${modules.join(',')}},cache={react:React,'lucide-react':LucideReact};
  function require(id){if(cache[id])return cache[id];if(!modules[id])throw Error('Missing fixture module '+id);const m={exports:{}};modules[id](m,m.exports,require);return cache[id]=m.exports;}
  const f=window.fixture={identity:'synthetic-user:tenant',pageId:'page-a',mode:'success',writes:[],pending:[],pages:{},listeners:new Set(),blocked:false};
  function savedPage(id){return f.pages[id]??={id:id.split(':')[0],project_id:'project',title:'Saved '+id,config:{version:1,blocks:[]},header_settings:{}};}
  const emit=()=>f.listeners.forEach(fn=>fn());
  cache['next/navigation']={useParams:()=>({slug:'team',id:'project',pageId:f.pageId}),useRouter:()=>({push(){}}),useSearchParams:()=>new URLSearchParams()};
  cache['@vectra/auth']={sessionIdentity:()=>f.identity};cache['@/context/AuthContext']={useAuth:()=>({user:{}})};
  cache['next/link']={__esModule:true,default:({children,...props})=>React.createElement('a',props,children)};
  cache['@tanstack/react-query']={useQueryClient:()=>({getQueryData:key=>savedPage(key[0]+':'+key[1])})};
  cache['@/lib/hooks/useProjectPages']={projectPageQueryKeys:{page:(id,identity)=>[id,identity]},
    useProjectPage:id=>{const [,render]=React.useState(0);React.useEffect(()=>{const refresh=()=>render(x=>x+1);f.listeners.add(refresh);return()=>f.listeners.delete(refresh)},[]);return {data:savedPage(id+':'+f.identity),isLoading:false}},
    useUpdateProjectPage:id=>{const owner=f.identity;return {mutateAsync:async patch=>{const mode=f.mode;f.writes.push({id,owner,patch});
      if(mode==='defer')await new Promise((resolve,reject)=>f.pending.push({resolve,reject}));
      if(mode==='error')throw Error('Offline '+('long-error-'.repeat(45))+' <img src=x onerror=alert(1)>');
      const current=savedPage(id+':'+owner);f.pages[id+':'+owner]={...current,...patch,header_settings:{...current.header_settings,...patch.header_settings}};emit();return f.pages[id+':'+owner];}}},
    useProjectPages:()=>({data:[]}),useCreateProjectPage:()=>({mutateAsync:async()=>({id:'new'})}),useDeleteProjectPage:()=>({mutate(){}})};
  cache['@/components/projectPage/LivePageCanvas']={__esModule:true,default:({config,onChange})=>React.createElement('div',{className:'min-w-0'},React.createElement('label',{className:'block min-w-0'},'Synthetic canvas editor',React.createElement('textarea',{
    'aria-label':'Page content',className:'block w-full min-h-[150px] bg-white dark:bg-dark-card text-gray-900 dark:text-white border border-gray-300',value:config.blocks[0]?.text??'',
    onChange:e=>onChange({version:1,blocks:[{id:'note',kind:'quote',span:'full',text:e.target.value}]})})),
    React.createElement('div',{'data-testid':'blur-editor'},React.createElement(require('quote').QuoteEditor,{
      block:config.blocks[0]??{id:'note',kind:'quote',span:'full',text:''},onUpdate:block=>onChange({version:1,blocks:[block]})}))) };
  cache['@/components/shared/Breadcrumbs']={__esModule:true,default:()=>React.createElement('nav',{'aria-label':'Breadcrumb',className:'min-w-0'},'Project / Handover')};
  cache['@/components/projectPage/PageTree']={PageTree:()=>null};cache['@/components/projectPage/NewClientPageModal']={NewClientPageModal:()=>null};
  const Route=require('route').default,root=ReactDOM.createRoot(document.getElementById('root'));
  const App=()=>React.createElement(Route);f.render=()=>root.render(React.createElement(App));
  f.remount=()=>{root.render(null);setTimeout(f.render,0)};
  f.switch=(id,identity=f.identity)=>{f.pageId=id;f.identity=identity;f.render()};
  f.finish=(failure=false)=>f.pending.splice(0).forEach(item=>failure?item.reject(Error('Synthetic delayed failure')):item.resolve());
  const original=Storage.prototype.setItem;Storage.prototype.setItem=function(...args){if(f.blocked)throw Error('Synthetic quota');return original.apply(this,args)};
  f.render();
})();`;
const origin='https://page-save-fixture.invalid';
const browser=await chromium.launch();
const screenshots=process.argv.includes('--screenshots');
const probe=process.argv.includes('--probe');
try{
for(const width of (probe?[360]:[360,390,768,1280,1440]))for(const theme of (probe?['light']:['light','dark'])){
  const context=await browser.newContext({viewport:{width,height:800},hasTouch:true,colorScheme:theme,reducedMotion:'reduce'});
  try{
    const errors=[],page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
      if(url.pathname==='/font.woff2')return route.fulfill({contentType:'font/woff2',body:font});
      if(url.pathname==='/app.js')return route.fulfill({contentType:'application/javascript',body:scripts+'\n;'+bundle});
      if(url.pathname==='/app.css')return route.fulfill({contentType:'text/css',body:read('packages/ui/src/vx/tokens.css')+'\n'+css+'\n@font-face{font-family:Geist;font-weight:100 900;src:url(/font.woff2)}:root{--font-geist-sans:Geist}'});
      return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en" class="'+theme+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body class="workspace-app"><div id="root"></div><script src="/app.js"></script></body></html>'});
    });
    const button=name=>page.getByRole('button',{name,exact:true}),content=page.getByRole('textbox',{name:'Page content'});
    const mode=value=>page.evaluate(value=>window.fixture.mode=value,value);
    const fits=async()=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'No document overflow');
      assert.deepEqual(await page.locator('.workspace-page-toolbar button, [aria-label="Page saving"], [aria-label="Page saving"] p').evaluateAll(nodes=>nodes.filter(node=>{
        const box=node.getBoundingClientRect();return box.x < -1 || box.right > innerWidth+1 || node.scrollWidth>node.clientWidth+1;
      }).map(node=>node.textContent)),[],'No clipped controls or save feedback');
    };
    const writes=()=>page.evaluate(()=>window.fixture.writes);
    await page.goto(origin);await expect(content).toBeVisible();await page.evaluate(()=>document.fonts.ready);
    await mode('error');await content.fill('Latest unsaved content');await button('Save now').click();await expect(button('Retry save')).toBeVisible();
    if(probe){
      console.log('BASELINE overflow pixels',await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
      console.log('BASELINE toolbar bounds',await page.locator('.workspace-page-toolbar button').evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,x:node.getBoundingClientRect().x,right:node.getBoundingClientRect().right,height:node.getBoundingClientRect().height}))));
      await mode('defer');await button('Retry save').focus();await button('Retry save').press('Enter');
      console.log('BASELINE retry active element',await page.evaluate(()=>document.activeElement?.outerHTML.slice(0,200)));
      await page.evaluate(()=>window.fixture.finish());await expect(button('Save now')).toBeVisible();continue;
    }
    await fits();await expect(page.getByRole('alert').first()).toContainText('Changes could not be saved');
    await expect(page.locator('img')).toHaveCount(0);await content.fill('Newest edit after error');
    // Let a repeated failure settle so the recovery/error view represents newest edits.
    await button('Save now').click();await expect(button('Retry save')).toBeVisible();
    await page.getByText('Save error details',{exact:true}).focus();await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('long-error-');await fits();
    if((width===360&&theme==='light')||(width===1440&&theme==='dark')){
      if(screenshots)await page.screenshot({path:output+'save-error-expanded-'+width+'-'+theme+'.png',fullPage:true});
    }
    await page.getByText('Save error details',{exact:true}).press('Enter');
    if(screenshots)await page.screenshot({path:output+'save-error-'+width+'-'+theme+'.png',fullPage:true});
    await mode('defer');await button('Retry save').focus();await button('Retry save').press('Enter');
    await expect(button('Saving…')).toBeFocused();
    const count=(await writes()).length;await page.keyboard.press('Enter');assert.equal((await writes()).length,count);
    await content.fill('Edited during request');await expect(content).toBeFocused();
    await page.evaluate(()=>window.fixture.finish());
    await expect.poll(async()=>(await writes()).length).toBe(count+1);
    await page.evaluate(()=>window.fixture.finish());await expect(button('Save now')).toHaveAttribute('aria-disabled','true');
    assert.equal((await writes()).at(-1).patch.config.blocks[0].text,'Edited during request');await expect(content).toBeFocused();
    await mode('error');await content.fill('Recover after remount');await button('Save now').click();await expect(button('Retry save')).toBeVisible();
    page.once('dialog',dialog=>dialog.accept());await page.reload();await expect(content).toHaveValue('Recover after remount');
    await expect(page.getByRole('status')).toContainText(['Review recovered changes']);
    const before=(await writes()).length;await page.waitForTimeout(1700);assert.equal((await writes()).length,before,'Recovery does not auto-save on mount');
    await fits();if(screenshots)await page.screenshot({path:output+'save-recovered-'+width+'-'+theme+'.png',fullPage:true});
    await mode('defer');await button('Save now').focus();await button('Save now').press('Enter');await expect(button('Saving…')).toBeFocused();
    await page.evaluate(()=>window.fixture.finish());await expect(button('Save now')).toBeFocused();
    await expect(button('Save now')).toHaveAttribute('aria-disabled','true');
    await page.evaluate(()=>window.fixture.remount());await expect(content).toHaveValue('Recover after remount');
    await expect(page.getByText('Recovered unsaved changes in this tab.')).toHaveCount(0);
    // Shortcut saves page edits, avoids duplicate writes and never steals editor focus.
    await mode('defer');await content.fill('Keyboard save');await page.keyboard.press('Control+s');await expect(button('Saving…')).toBeVisible();
    const keyboardCount=(await writes()).length;await page.keyboard.press('Control+s');assert.equal((await writes()).length,keyboardCount);
    await page.evaluate(()=>window.fixture.finish());await expect(content).toBeFocused();
    await expect(button('Save now')).toHaveAttribute('aria-disabled','true');
    await mode('defer');const title=page.locator('.workspace-project-title');
    await title.fill('Title saved while focused');
    await title.evaluate(node=>{const range=document.createRange();range.setStart(node.firstChild,5);range.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(range)});
    await page.keyboard.press('Meta+s');
    await expect.poll(async()=>(await writes()).at(-1).patch.title).toBe('Title saved while focused');
    await expect(title).toBeFocused();assert.equal(await page.evaluate(()=>getSelection().anchorOffset),5);
    await page.evaluate(()=>window.fixture.finish());
    await expect(button('Save now')).toHaveAttribute('aria-disabled','true');
    const blurEditor=page.getByTestId('blur-editor').locator('[contenteditable]');
    await blurEditor.fill('Blur-only block saved by shortcut');await page.keyboard.press('Control+s');
    await expect.poll(async()=>(await writes()).at(-1).patch.config?.blocks[0].text).toBe('Blur-only block saved by shortcut');
    await expect(blurEditor).toBeFocused();await page.evaluate(()=>window.fixture.finish());
    await expect(button('Save now')).toHaveAttribute('aria-disabled','true');
    // Memory fallback remains honest and is isolated from other pages and identities.
    await page.evaluate(()=>{window.fixture.blocked=true;window.fixture.mode='error'});await content.fill('Memory-only draft');await button('Save now').click();
    await expect(page.getByRole('alert').last()).toContainText('Keep this tab open');await expect(button('Retry save')).toBeVisible();
    await page.evaluate(()=>window.fixture.switch('page-b'));await expect(content).toHaveValue('');
    await page.evaluate(()=>window.fixture.switch('page-a','other-user:tenant'));await expect(content).toHaveValue('');
    await page.evaluate(()=>window.fixture.switch('page-a','synthetic-user:tenant'));await expect(content).toHaveValue('Memory-only draft');
    await fits();
    for(const control of await page.locator('.workspace-page-toolbar button, [aria-label="Page saving"] button').all()){
      const box=await control.boundingBox();assert.ok(box.height>=44&&box.width>=44,'44px action targets');
    }
    await mode('success');await button('Save now').click();await expect(button('Save now')).toHaveAttribute('aria-disabled','true');
    await expect(page.getByRole('alert')).toHaveCount(0);
    assert.deepEqual(errors,[]);console.log('PASS',width,theme);
  }finally{await context.close();}
}
}finally{await browser.close();}
