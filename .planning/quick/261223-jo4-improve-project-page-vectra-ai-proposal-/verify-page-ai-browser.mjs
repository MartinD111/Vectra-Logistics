// Run from the repository root with the installed @playwright/test on NODE_PATH.
// Pass --screenshots only to deliberately refresh the tracked screenshots.
// Actual page panel/workflow/review/validation/history/CSS; synthetic completion and host,
// no auth, live provider, persistence or application container activity.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
const require = createRequire(import.meta.url), { chromium, expect } = require('@playwright/test');
const read = file => readFileSync(file, 'utf8');
const src = 'apps/workspaces/src/', ui = 'packages/ui/src/';
const files = {
  panel: src + 'components/projectPage/ProjectPageAiPanel.tsx',
  '@/components/miniProgram/AiGeneratePanel': src + 'components/miniProgram/AiGeneratePanel.tsx',
  '../projectPage/pageProposalReview': src + 'components/projectPage/pageProposalReview.tsx',
  '../../lib/projectPage/aiWorkflow': src + 'lib/projectPage/aiWorkflow.ts',
  '@/lib/projectPage/aiPatch': src + 'lib/projectPage/aiPatch.ts',
  './aiPatch': src + 'lib/projectPage/aiPatch.ts',
  '@/lib/projectPage/blocks': src + 'lib/projectPage/blocks.ts',
  './blocks': src + 'lib/projectPage/blocks.ts',
  '../ai/patchProtocol': src + 'lib/ai/patchProtocol.ts',
  history: src + 'lib/projectPage/canvasCommands.ts',
  translate: ui + 'i18n/translate.ts', './en': ui + 'i18n/en/index.ts',
};
for (const name of ['common', 'a11y', 'auth', 'launch', 'risk', 'shell', 'status', 'fleet', 'programs']) files['./' + name] = ui + 'i18n/en/' + name + '.ts';
const modules = Object.entries(files).map(([id, path]) => JSON.stringify(id) + ':(module,exports,require)=>{' + ts.transpileModule(read(path), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText + '}');
const config = require('tailwindcss/loadConfig')(resolve('apps/workspaces/tailwind.config.ts'));
const { css } = await require('postcss')([require('tailwindcss')({ ...config, content: Object.values(files).map(file => ({ raw: read(file), extension: 'tsx' })) })])
  .process(read(src + 'app/globals.css').replace(/^@import .*$/gm, ''), { from: undefined });
const fonts = {
  '/geist.woff2': readFileSync('node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2'),
  '/mono.woff2': readFileSync('node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2'),
};
const scripts = ['react/umd/react.development.js', 'react-dom/umd/react-dom.development.js', 'lucide-react/dist/umd/lucide-react.min.js']
  .map(file => read('node_modules/' + file)).join('\n;window.react=window.React;\n');
const bundle = `(()=>{
  const process={env:{NODE_ENV:'development'}}, modules={${modules.join(',')}}, cache={react:React,'lucide-react':LucideReact};
  const unused=()=>{throw Error('Mini Program workflow must not run in a page fixture')};
  cache['@/lib/miniProgram/blocks']={blockDef:unused};
  cache['@/lib/miniProgram/aiPatch']={applyPatch:unused,buildPatchRequest:unused,parseProposal:unused,describeOperation:unused};
  cache['../../lib/miniProgram/aiAttachments']={attachmentContext:unused,readAiAttachment:unused};
  cache['../../lib/miniProgram/aiWorkflow']={runProgramWorkflow:unused};
  function require(id){if(cache[id])return cache[id];if(!modules[id])throw Error('Missing fixture module '+id);const m={exports:{}};modules[id](m,m.exports,require);return cache[id]=m.exports;}
  const translations=require('translate');cache['@vectra/ui']={useT:()=>({t:translations.translate,tn:translations.translatePlural})};
  const patch=require('@/lib/projectPage/aiPatch'),{PageConfigHistory}=require('history');
  const initial={version:1,blocks:[{id:'a',kind:'heading',span:'full',level:1,text:'Original handover'},
    {id:'b',kind:'quote',span:'full',text:'Original note'},
    {id:'c',kind:'crm-clients',span:'half',title:'Key clients',secretExtension:'PRIVATE_CRM_EXT'},
    {id:'opaque',kind:'mini-program',span:'full',programId:'PRIVATE_PROGRAM',extension:'PRIVATE_EXTENSION'}]};
  const long='Updated handover '+('longcontent'.repeat(65))+' <img src=x onerror="window.injected=true">';
  const fixture=window.fixture={mode:'valid',requests:[],pending:[],aborts:0,applied:0,lastBatch:null,replySequence:0};
  const envelope=(reply,operations,limitations=[])=>({text:JSON.stringify({version:1,reply,limitations,operations})});
  function response(req,mode){
    const payload=JSON.parse(req.prompt);
    const context=payload.originalRequest?.context??payload.context;
    const sequence=++fixture.replySequence;
    if(mode==='clarify')return envelope('Could you clarify what sections you need? <img src=x onerror="window.injected=true">',[],['Live GPS tracking is unsupported. <script>window.injected=true</script>']);
    if(mode==='crm')return envelope('Added live CRM clients block.',[
      {op:'insert',index:1,block:{id:'crm-'+sequence,kind:'crm-clients',span:'half',title:'Partner accounts'}},
    ]);
    if(mode==='repair')return fixture.requests.filter(r=>r.prompt.includes('validationError')).length===0
      ?envelope('Bad first try',[{op:'insert',index:0,block:{id:'bad',kind:'divider',span:'full',extra:'nope'}}])
      :envelope('Repaired proposal.',[{op:'update',targetId:'a',changes:{text:'Repaired heading'}}]);
    if(mode==='dependent')return envelope('Two dependent changes ready.',[
      {op:'insert',index:1,block:{id:'intro',kind:'heading',span:'full',level:2,text:'First draft'}},
      {op:'update',targetId:'intro',changes:{text:'Edited draft'}},
    ]);
    if(mode==='sequential')return envelope('Two sequential heading edits.',[
      {op:'update',targetId:'a',changes:{text:'Intermediate heading'}},
      {op:'update',targetId:'a',changes:{text:'Final heading'}},
    ]);
    if(mode==='invalid')return envelope('Invalid block',[{op:'insert',block:{id:'bad',kind:'divider',span:'full'}}]);
    if(mode==='opaque')return envelope('Remove opaque',[{op:'remove',targetId:'opaque'}]);
    const operations=context.insertionIndex!==undefined
      ?[{op:'insert',index:mode==='wrong-slash'?0:context.insertionIndex,block:{id:'insert-'+sequence,kind:'callout',span:'full',text:'Filled slash content'}}]
      :context.selectedId?[{op:'update',targetId:context.selectedId,changes:{text:'Selected content updated'}}]
      :payload.previousProposal
      ?[{op:'update',targetId:'a',changes:{text:'Refined handover'}},{op:'insert',index:1,block:{id:'new-'+sequence,kind:'callout',span:'full',text:'Refined note.'}}]
      :[{op:'update',targetId:'a',changes:{text:long}},{op:'insert',index:1,block:{id:'new-'+sequence,kind:'callout',span:'full',text:'Keep user control.'}}];
    return envelope(payload.previousProposal?'Proposal updated with your refinement.':'Draft ready for review <img src=x onerror="window.injected=true">.',operations);
  }
  const capability={config:{provider:'openai',hasApiKey:true},isLoading:false,error:null,refetch:async()=>null,
    complete:(req,options)=>{fixture.requests.push(req);options.signal.addEventListener('abort',()=>fixture.aborts++);
      if(fixture.mode==='error')return Promise.reject(new Error('Synthetic provider unavailable'));
      if(fixture.mode==='delay')return new Promise(resolve=>fixture.pending.push(()=>resolve(response(req,'valid'))));
      return Promise.resolve(response(req,fixture.mode));}};
  fixture.finish=()=>fixture.pending.splice(0).forEach(finish=>finish());
  cache['@/lib/hooks/useAi']={useAiComplete:()=>capability};const Panel=require('panel').default;
  function Host(){
    const [page,setPage]=React.useState('synthetic-page'),[open,setOpen]=React.useState(false),[selected,setSelected]=React.useState('a');
    const [intent,setIntent]=React.useState({key:0,index:undefined}),[draft,setDraft]=React.useState(initial),[revision,setRevision]=React.useState(0);
    const history=React.useRef(new PageConfigHistory(initial)),live=React.useRef(0),opener=React.useRef(null);
    const publish=next=>{history.current.commit();history.current.apply(next);history.current.commit();live.current++;setRevision(live.current);setDraft(next);};
    const start=index=>{setIntent(previous=>({key:previous.key+1,index}));setOpen(true)};
    const apply=(operations,base,target)=>{if(base!==live.current)return 'Your page changed after this request. Generate a new proposal.';
      try{publish(patch.applyPagePatch(history.current.current,operations,target,intent.index));fixture.applied++;fixture.lastBatch=operations;return null}catch(error){return error.message}};
    return React.createElement('main',{style:{maxWidth:1000,margin:'auto',padding:12}},
      React.createElement('div',{style:{display:'flex',flexWrap:'wrap',gap:8}},
        React.createElement('button',{ref:opener,onClick:()=>start(undefined)},'Open page AI'),
        React.createElement('button',{onClick:()=>start(1)},'Open slash AI'),
        React.createElement('button',{onClick:()=>setSelected(value=>value==='a'?'b':'a')},'Switch selected block'),
        React.createElement('button',{onClick:()=>publish({...history.current.current,blocks:history.current.current.blocks.map(block=>block.id==='a'?{...block,text:'Manual content'}:block)})},'Manual edit'),
        React.createElement('button',{onClick:()=>{const next=history.current.undo();live.current++;setRevision(live.current);setDraft(next)}},'Undo accepted changes'),
        React.createElement('button',{onClick:()=>{setOpen(false);setPage('another-page')}},'Switch page')),
      open&&React.createElement(Panel,{key:page+intent.key,document:{projectId:'synthetic-project',pageId:page,title:'Handover '+('title'.repeat(80)),config:draft,insertionIndex:intent.index},
        selectedId:selected,revision,onApply:apply,onClose:()=>{setOpen(false);requestAnimationFrame(()=>opener.current?.focus())}}),
      React.createElement('pre',{id:'draft',hidden:true},JSON.stringify(draft)));
  }
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(React.StrictMode,null,React.createElement(Host)));
})();`;
const origin = 'https://page-ai-fixture.invalid';
const screenshots = process.argv.includes('--screenshots');
const output = '.planning/quick/261223-jo4-improve-project-page-vectra-ai-proposal-/';
async function fits(page) {
  const wide = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('main,section,[role=region],[role=log],li,dl,dd,article')]
    .filter(node => node.clientWidth && node.scrollWidth > node.clientWidth + 1).map(node => [node.tagName, node.clientWidth, node.scrollWidth]));
  assert.deepEqual(wide, [], 'Horizontal overflow ' + JSON.stringify(wide));
}
async function verify(page, width, theme) {
  const button = name => page.getByRole('button', { name, exact: true });
  const mode = value => page.evaluate(value => { window.fixture.mode = value; }, value);
  const draft = () => page.locator('#draft').textContent().then(JSON.parse);
  const panel = page.getByRole('region', { name: 'Vectra AI for this page', exact: true });
  const log = panel.getByRole('log', { name: 'Conversation', exact: true });
  const review = page.getByRole('region', { name: 'Review page changes', exact: true });
  const prompt = () => panel.getByRole('textbox').first();
  const generate = async () => { await prompt().press('Control+Enter'); };

  await page.goto(origin);
  await button('Open page AI').press('Enter');
  await expect(prompt()).toBeFocused();
  await expect(panel).not.toContainText('PROGRAM ASSISTANT');

  // 1. Initial multi-turn draft + XSS safety in reply and review
  await prompt().fill('Draft the handover content');
  const initial = await draft();
  await generate();
  await expect(review).toBeFocused();
  assert.deepEqual(await draft(), initial);
  await expect(log.locator('article')).toHaveCount(2);
  await expect(log).toContainText('<img src=x');
  await expect(log.locator('img')).toHaveCount(0);
  await expect(review.getByRole('checkbox')).toHaveCount(2);
  await expect(panel.getByRole('textbox')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(review.getByRole('checkbox').first()).toBeFocused();
  await review.locator('summary').first().press('Enter');
  await expect(review).toContainText('<img src=x');
  await expect(review.locator('img')).toHaveCount(0);
  assert.equal(await page.evaluate(() => window.injected), undefined);
  await fits(page);
  if (screenshots && ((width === 360 && theme === 'light') || (width === 1440 && theme === 'dark'))) {
    await panel.screenshot({ path: output + 'page-ai-expanded-' + width + '-' + theme + '.png' });
  }

  // 2. Selective partial apply + undo + reject
  await review.getByRole('checkbox').nth(1).uncheck();
  await button('Apply selected changes').press('Enter');
  assert.equal((await draft()).blocks[0].text.startsWith('Updated handover'), true);
  assert.deepEqual((await draft()).blocks[2], initial.blocks[2]);
  assert.deepEqual((await draft()).blocks[3], initial.blocks[3]);
  await expect(button('Apply all changes')).toBeDisabled();
  await button('Undo accepted changes').click();
  assert.deepEqual(await draft(), initial);
  await button('Reject all changes').click();
  await expect(prompt()).toBeFocused();

  // 3. Multi-turn refinement keeps conversation history and sends previousProposal
  await mode('valid');
  await prompt().fill('Create initial handover');
  await generate();
  await expect(review).toBeVisible();
  await button('Revise request').click();
  await expect(prompt()).toBeFocused();
  // In multi-turn workflow mode, Revise keeps current proposal until user sends follow-up.
  await expect(review).toBeVisible();
  await prompt().fill('Refine the heading and note');
  await button('Send follow-up').click();
  await expect(review).toBeVisible();
  const lastPayload = await page.evaluate(() => JSON.parse(window.fixture.requests.at(-1).prompt));
  assert.equal(lastPayload.messages.length, 5);
  assert.equal(lastPayload.previousProposal?.status, 'unapplied');
  assert.equal(lastPayload.previousProposal?.operations.length, 2);
  await expect(review).toContainText('Refined handover');
  // A failed follow-up must keep the current proposal visible and usable.
  await mode('error');
  await prompt().fill('Follow-up that fails');
  await button('Send follow-up').click();
  await expect(panel.getByRole('alert')).toContainText('Synthetic provider unavailable');
  await expect(review).toBeVisible();
  await expect(review).toContainText('Refined handover');
  await expect(prompt()).toHaveValue('Follow-up that fails');
  await button('Reject all changes').click();

  // 4. Clarifying / limitations-only reply (operations: []) leaves draft untouched
  await mode('clarify');
  await prompt().fill('Pomagaj mi s stranjo');
  await generate();
  await expect(review).toBeHidden();
  const limSummary = panel.locator('summary', { hasText: '1 limitation noted' });
  await expect(limSummary).toBeVisible();
  await limSummary.click();
  await expect(panel).toContainText('<script>window.injected=true</script>');
  assert.equal(await page.evaluate(() => window.injected), undefined);
  assert.deepEqual(await draft(), initial);

  // 5. CRM clients proposal includes live-list note without fake records
  await mode('crm');
  await prompt().fill('Add a CRM client list');
  await generate();
  await expect(review).toBeVisible();
  await review.locator('summary').click();
  await expect(review).toContainText("workspace's live CRM client list");
  await button('Reject all changes').click();

  // 6. Ordered sequential patch preview tracks selected prefix
  await mode('sequential');
  await prompt().fill('Adjust heading twice');
  await generate();
  const changes = review.getByRole('listitem');
  await expect(changes).toHaveCount(2);
  for (const row of [changes.first(), changes.last()]) await row.locator('summary').click();
  await expect(changes.first().locator('dd')).toHaveText(['Before: Original handover', 'After: Intermediate heading']);
  await expect(changes.last().locator('dd')).toHaveText(['Before: Intermediate heading', 'After: Final heading']);
  await changes.first().getByRole('checkbox').uncheck();
  await expect(changes.last().locator('dd')).toHaveText(['Before: Original handover', 'After: Final heading']);
  await expect(button('Apply all changes')).toHaveCount(0);
  const appliedBefore = await page.evaluate(() => window.fixture.applied);
  await button('Select all changes').press('Enter');
  await expect(changes.first().getByRole('checkbox')).toBeChecked();
  await expect(changes.last().locator('dd')).toHaveText(['Before: Intermediate heading', 'After: Final heading']);
  await expect(button('Apply all changes')).toBeEnabled();
  assert.equal(await page.evaluate(() => window.fixture.applied), appliedBefore);
  assert.deepEqual(await draft(), initial);
  await changes.first().getByRole('checkbox').uncheck();
  await expect(changes.last().locator('dd')).toHaveText(['Before: Original handover', 'After: Final heading']);
  assert.deepEqual(await draft(), initial);
  await button('Apply selected changes').press('Enter');
  assert.deepEqual(await page.evaluate(() => window.fixture.lastBatch), [
    { op: 'update', targetId: 'a', changes: { text: 'Final heading' } },
  ]);
  assert.deepEqual(await draft(), { ...initial, blocks: [{ ...initial.blocks[0], text: 'Final heading' }, ...initial.blocks.slice(1)] });
  await expect(button('Apply all changes')).toBeDisabled();
  await button('Undo accepted changes').click();
  assert.deepEqual(await draft(), initial);
  await button('Reject all changes').click();
  await expect(prompt()).toBeFocused();

  // 7. Removing prerequisite blocks dependent subset
  await mode('dependent');
  await prompt().fill('Insert and update intro');
  await generate();
  await expect(changes).toHaveCount(2);
  await changes.last().locator('summary').click();
  await expect(changes.last().locator('dd')).toHaveText(['Before: First draft', 'After: Edited draft']);
  await changes.first().getByRole('checkbox').uncheck();
  await expect(button('Apply selected changes')).toBeDisabled();
  await expect(review.getByRole('alert').first()).toContainText('Include its insert');
  await button('Select all changes').click();
  await expect(button('Apply all changes')).toBeEnabled();
  await expect(review.getByRole('alert')).toHaveCount(0);
  assert.deepEqual(await draft(), initial);
  await button('Apply all changes').click();
  assert.equal((await draft()).blocks[1].text, 'Edited draft');
  await button('Undo accepted changes').click();
  assert.deepEqual(await draft(), initial);

  // 8. Automatic single repair retry on invalid first draft, plus hard errors
  await mode('repair');
  await prompt().fill('Update heading with retry');
  await generate();
  await expect(review).toContainText('Repaired heading');
  await button('Reject all changes').click();
  await mode('invalid');
  await prompt().fill('Try invalid op');
  await generate();
  await expect(panel.getByRole('alert')).toContainText('Destination');
  assert.deepEqual(await draft(), initial);
  await expect(prompt()).toHaveValue('Try invalid op');
  await mode('opaque');
  await prompt().fill('Remove opaque');
  await generate();
  await expect(panel.getByRole('alert')).toContainText('Linked mini programs');
  await mode('error');
  await prompt().fill('Trigger provider error');
  await generate();
  await expect(panel.getByRole('alert')).toContainText('Synthetic provider unavailable');

  // 9. Cancellation via Escape and Cancel button restores prompt and drops late response
  await mode('delay');
  await prompt().fill('Cancelled prompt');
  await generate();
  await expect(button('Cancel generation')).toBeVisible();
  await expect(prompt()).toHaveAttribute('readonly', '');
  await expect(prompt()).toHaveAttribute('aria-readonly', 'true');
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await expect(prompt()).toBeFocused();
  await expect(prompt()).not.toHaveAttribute('readonly', '');
  await expect(prompt()).toHaveValue('Cancelled prompt');
  await page.evaluate(() => window.fixture.finish());
  await expect(review).toBeHidden();

  await mode('delay');
  await prompt().fill('Cancelled by button');
  await generate();
  await button('Cancel generation').click();
  await expect(prompt()).toBeFocused();
  await expect(prompt()).toHaveValue('Cancelled by button');
  await page.evaluate(() => window.fixture.finish());
  await expect(review).toBeHidden();

  // 10. Manual edit invalidates in-flight proposal
  await mode('delay');
  await prompt().fill('Draft before manual edit');
  await generate();
  await button('Manual edit').click();
  await page.evaluate(() => window.fixture.finish());
  await expect(review).toBeVisible();
  await expect(button('Apply all changes')).toBeDisabled();
  await button('Reject all changes').click();
  await button('Undo accepted changes').click();

  // 11. Selected-block scope change cancels in-flight request
  const scope = panel.getByRole('group');
  await scope.getByRole('button', { name: /selected/i }).click();
  await mode('delay');
  await prompt().fill('Edit selected block');
  await generate();
  await button('Switch selected block').click();
  await expect(button('Switch selected block')).toBeFocused();
  await page.evaluate(() => window.fixture.finish());
  await expect(review).toBeHidden();
  await mode('valid');
  await prompt().fill('Update current selection');
  await generate();
  await expect(review).toBeFocused();
  await button('Apply all changes').click();
  assert.equal((await draft()).blocks[1].text, 'Selected content updated');

  // 12. New conversation clears log and state
  await expect(button('New conversation')).toBeVisible();
  await button('New conversation').click();
  await expect(log).toHaveCount(0);
  await expect(prompt()).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(button('Open page AI')).toBeFocused();

  // 13. Slash insertion scope + touch targets + responsive overflow
  await button('Open slash AI').click();
  await prompt().fill('Insert a filled block');
  await mode('wrong-slash');
  await generate();
  await expect(panel.getByRole('alert')).toContainText('captured position');
  await mode('valid');
  await generate();
  await expect(review.getByRole('checkbox')).toHaveCount(1);
  const summary = review.locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.evaluate(async () => document.fonts.ready);
  await fits(page);
  for (const target of [button('Apply all changes'), button('Reject all changes'), panel.getByRole('button', { name: 'Close AI conversation' }), summary]) {
    const box = await target.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, 'Touch target');
  }
  if (screenshots) await review.screenshot({ path: output + 'page-ai-' + width + '-' + theme + '.png' });
  await button('Apply all changes').tap();
  assert.equal((await draft()).blocks[1].text, 'Filled slash content');
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(button('Open page AI')).toBeFocused();

  // 14. Switching pages drops in-flight response & zero private field leakage
  await button('Open page AI').click();
  await prompt().fill('Obsolete request');
  await mode('delay');
  await generate();
  const count = await page.evaluate(() => window.fixture.applied);
  await button('Switch page').click();
  await page.evaluate(() => window.fixture.finish());
  await expect(panel).toBeHidden();
  assert.equal(await page.evaluate(() => window.fixture.applied), count);
  assert.equal(await page.evaluate(() => window.fixture.requests.some(req => req.prompt.includes('PRIVATE_'))), false);
}
const browser = await chromium.launch();
try {
  for (const width of [360, 390, 768, 1280, 1440]) for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, locale: 'en-US', colorScheme: theme, reducedMotion: 'reduce' });
    try {
      const errors = [];
      const page = await context.newPage();
      page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
      page.setDefaultTimeout(5000);
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (Object.hasOwn(fonts, url.pathname)) return route.fulfill({ contentType: 'font/woff2', body: fonts[url.pathname] });
        if (url.pathname === '/app.js') return route.fulfill({ contentType: 'application/javascript', body: scripts + '\n;' + bundle });
        if (url.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: read(ui + 'vx/tokens.css') + '\n' + css + `
          @font-face{font-family:Geist;font-weight:100 900;src:url(/geist.woff2)} @font-face{font-family:GeistMono;font-weight:100 900;src:url(/mono.woff2)} :root{--font-geist-sans:Geist;--font-geist-mono:GeistMono}
        ` });
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en" class="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body class="workspace-app"><div id="root"></div><script src="/app.js"></script></body></html>` });
      });
      await verify(page, width, theme);
      assert.deepEqual(errors, []);
      console.log('PASS', width, theme);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
