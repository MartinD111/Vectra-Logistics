#!/usr/bin/env node
/**
 * Real, zero-mock AI benchmark & diagnostic runner for Project Page AI.
 *
 * Uses live HTTP requests to an OpenAI-compatible Ollama endpoint (default
 * http://127.0.0.1:11434 — use 127.0.0.1, not localhost, on Windows to avoid
 * IPv6 timeouts).
 *
 * Loads the real TypeScript modules via ts-node/register (matching
 * scripts/test-web.mjs). Never mocks AI output, never touches any database,
 * and never prints secrets or API keys.
 *
 * Usage:
 *   node scripts/test-page-ai-real.mjs
 *   node scripts/test-page-ai-real.mjs --model=gemma4:e2b --reasoning-off=always
 *   node scripts/test-page-ai-real.mjs --mode=legacy --only=S1-SL,S3-SL
 *   node scripts/test-page-ai-real.mjs --out=scripts/.tmp-page-ai-real-report.json --verbose
 */
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiRequire = createRequire(path.join(root, 'apps/api/package.json'));

function parseArgs(argv) {
  const opts = {
    endpoint: 'http://127.0.0.1:11434',
    model: 'qwen3:4b',
    mode: 'auto',
    reasoningOff: 'auto',
    only: null,
    out: path.join(root, 'scripts/.tmp-page-ai-real-report.json'),
    timeoutMs: 90_000,
    warmup: true,
    verbose: false,
  };
  for (const arg of argv) {
    if (arg === '--no-warmup') opts.warmup = false;
    else if (arg === '--verbose') opts.verbose = true;
    else if (arg.startsWith('--endpoint=')) opts.endpoint = arg.slice('--endpoint='.length).replace(/\/+$/, '');
    else if (arg.startsWith('--model=')) opts.model = arg.slice('--model='.length);
    else if (arg.startsWith('--mode=')) opts.mode = arg.slice('--mode='.length);
    else if (arg.startsWith('--reasoning-off=')) opts.reasoningOff = arg.slice('--reasoning-off='.length);
    else if (arg.startsWith('--only=')) opts.only = new Set(arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean));
    else if (arg.startsWith('--out=')) opts.out = path.resolve(root, arg.slice('--out='.length));
    else if (arg.startsWith('--timeout-ms=')) opts.timeoutMs = Number(arg.slice('--timeout-ms='.length));
    else if (arg === '--help' || arg === '-h') {
      console.log('Options: --endpoint=URL --model=NAME --mode=auto|workflow|legacy --reasoning-off=auto|always|never --only=ID1,ID2 --out=PATH --timeout-ms=MS --no-warmup --verbose');
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  if (!['auto', 'workflow', 'legacy'].includes(opts.mode)) throw new Error(`Invalid --mode=${opts.mode}`);
  if (!['auto', 'always', 'never'].includes(opts.reasoningOff)) throw new Error(`Invalid --reasoning-off=${opts.reasoningOff}`);
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 1_000) throw new Error(`Invalid --timeout-ms=${opts.timeoutMs}`);
  return opts;
}

function loadPageAiModules(requestedMode) {
  process.env.TS_NODE_PROJECT = path.join(root, 'apps/workspaces/tsconfig.json');
  process.env.TS_NODE_COMPILER_OPTIONS = JSON.stringify({
    module: 'commonjs',
    moduleResolution: 'node',
    jsx: 'react-jsx',
    target: 'es2022',
    incremental: false,
  });
  apiRequire('ts-node/register');

  const patchPath = path.join(root, 'apps/workspaces/src/lib/projectPage/aiPatch.ts');
  const workflowPath = path.join(root, 'apps/workspaces/src/lib/projectPage/aiWorkflow.ts');
  const aiPatch = apiRequire(patchPath);

  let aiWorkflow = null;
  let workflowLoadError = null;
  if (requestedMode !== 'legacy' && existsSync(workflowPath)) {
    try {
      const mod = apiRequire(workflowPath);
      if (typeof mod.runPageWorkflow === 'function') aiWorkflow = mod;
      else workflowLoadError = 'aiWorkflow.ts does not export runPageWorkflow';
    } catch (err) {
      workflowLoadError = err instanceof Error ? err.message : String(err);
    }
  }

  if (requestedMode === 'workflow' && !aiWorkflow) {
    throw new Error(`--mode=workflow requested, but aiWorkflow.ts could not be loaded: ${workflowLoadError ?? 'file missing'}`);
  }

  const mode = requestedMode === 'auto' ? (aiWorkflow ? 'workflow' : 'legacy') : requestedMode;
  return { aiPatch, aiWorkflow, mode, workflowLoadError };
}

function shouldDisableReasoning(model, policy) {
  if (policy === 'always') return true;
  if (policy === 'never') return false;
  return /^(?:qwen3|gemma4)(?::|$)/i.test(model);
}

function tryParseJson(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, value: null };
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return { ok: true, value: JSON.parse(stripped) };
  } catch {
    return { ok: false, value: null };
  }
}

async function warmupModel(endpoint, model) {
  const t0 = Date.now();
  const res = await fetch(`${endpoint}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, keep_alive: '5m' }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Warmup failed for ${model}: HTTP ${res.status}`);
  await res.json();
  return Date.now() - t0;
}

/**
 * Mirrors apps/workspaces/src/lib/api/ai.api.ts `completeLocal` exactly,
 * while recording per-call diagnostics (latency, token usage, reasoning tokens, JSON validity).
 */
function createLocalCompleter({ endpoint, model, reasoningOff, timeoutMs, verbose }) {
  return async function complete(req, options = {}) {
    const calls = options._calls ?? [];
    const t0 = Date.now();
    const disableReasoning = req.json && shouldDisableReasoning(model, reasoningOff);
    const useSchema = req.json && /^(?:qwen3|gemma4)(?::|$)/i.test(model) && !!req.localJsonSchema;
    const format = useSchema
      ? { type: 'json_schema', json_schema: { name: 'patch', strict: true, schema: req.localJsonSchema } }
      : { type: 'json_object' };
    const messages = [];
    if (req.system) messages.push({ role: 'system', content: req.system });
    messages.push({ role: 'user', content: req.prompt });

    const limitMs = options.timeoutMs ?? timeoutMs;
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort(options.signal?.reason ?? new DOMException('Request cancelled', 'AbortError'));
    if (options.signal) {
      if (options.signal.aborted) onExternalAbort();
      else options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(new DOMException(`Timed out after ${limitMs}ms`, 'TimeoutError')), limitMs);

    try {
      const res = await fetch(`${endpoint}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          ...(disableReasoning ? { reasoning_effort: 'none', temperature: 0 } : {}),
          ...(req.json ? { response_format: format } : {}),
          ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
        }),
      });
      const elapsedMs = Date.now() - t0;
      if (!res.ok) {
        let msg = `Local model request failed (${res.status})`;
        try {
          const errPayload = await res.json();
          if (errPayload?.error?.message) msg = errPayload.error.message;
          else if (typeof errPayload?.error === 'string') msg = errPayload.error;
        } catch { /* keep generic */ }
        calls.push({ status: res.status, elapsedMs, validJson: false, error: msg });
        throw new Error(msg);
      }
      const data = await res.json();
      const message = data?.choices?.[0]?.message ?? {};
      const text = typeof message.content === 'string' ? message.content : '';
      const reasoningLen = typeof message.reasoning === 'string' ? message.reasoning.length : 0;
      const parsed = tryParseJson(text);
      const record = {
        status: res.status,
        elapsedMs,
        validJson: parsed.ok,
        finishReason: data?.choices?.[0]?.finish_reason ?? null,
        promptTokens: data?.usage?.prompt_tokens ?? null,
        completionTokens: data?.usage?.completion_tokens ?? null,
        reasoningLen,
        responseChars: text.length,
        usedJsonSchema: useSchema,
        reasoningOffApplied: Boolean(disableReasoning),
      };
      calls.push(record);
      if (verbose) {
        console.log(`  [call #${calls.length}] ${elapsedMs}ms status=${res.status} json=${parsed.ok} finish=${record.finishReason} chars=${text.length} reasoningChars=${reasoningLen}`);
      }
      return { text, provider: 'local', model };
    } catch (err) {
      const elapsedMs = Date.now() - t0;
      const isAbort = err?.name === 'AbortError' || controller.signal.aborted;
      calls.push({
        status: 0,
        elapsedMs,
        validJson: false,
        aborted: isAbort,
        error: err instanceof Error ? err.message : String(err),
      });
      if (isAbort && options.signal?.aborted) {
        throw new DOMException('Request cancelled', 'AbortError');
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener('abort', onExternalAbort);
    }
  };
}

function emptyDoc(title = 'Test Page') {
  return {
    projectId: 'proj-real-ai',
    pageId: 'page-real-ai',
    title,
    config: { version: 1, blocks: [] },
  };
}

function editableExistingDoc() {
  return {
    projectId: 'proj-real-ai',
    pageId: 'page-existing',
    title: 'Daily Dispatch',
    config: {
      version: 1,
      blocks: [
        { id: 'hdr-1', kind: 'heading', span: 'full', level: 2, text: 'Stari naslov' },
        { id: 'mp-linked', kind: 'mini-program', span: 'full', programId: 'prog-real-123' },
        { id: 'call-1', kind: 'callout', span: 'full', text: 'Preveri dokumente pred odhodom.' },
      ],
    },
  };
}

function reorderDoc() {
  return {
    projectId: 'proj-real-ai',
    pageId: 'page-reorder',
    title: 'Dnevna odprema',
    config: {
      version: 1,
      blocks: [
        { id: 'hdr-top', kind: 'heading', span: 'full', level: 1, text: 'Dnevna odprema' },
        {
          id: 'tasks-1',
          kind: 'checklist',
          span: 'full',
          items: [
            { id: 't1', text: 'Potrdi voznike', done: false },
            { id: 't2', text: 'Preveri CMR obrazce', done: true },
            { id: 't3', text: 'Obvesti skladišče', done: false },
          ],
        },
        {
          id: 'tbl-1',
          kind: 'table',
          span: 'full',
          rows: [
            ['Vozilo', 'Relacija', 'Status'],
            ['LJ-101', 'Ljubljana - München', 'Na poti'],
            ['MB-204', 'Maribor - Dunaj', 'Naklad'],
          ],
        },
        { id: 'mp-keep', kind: 'mini-program', span: 'full', programId: 'prog-keep-999' },
      ],
    },
  };
}

function buildScenarios({ aiPatch }) {
  const crmSupported = aiPatch.isAiPageKind('crm-clients');
  const unsupportedKeywords = /email|e-pošt|e-mail|pošilj|gps|sledenj|track|live|ni podprt|not support|unsupported|cannot|ne morem|ročno|manual|limit|omejit/i;
  const hallucinatedUnsupportedKind = (ops) =>
    (ops ?? []).filter((o) => o.op === 'insert' && !aiPatch.isAiPageKind(o.block?.kind));

  return [
    {
      id: 'S1-SL',
      lang: 'SL',
      task: 'create',
      doc: () => emptyDoc('Dnevni transporti'),
      selectedId: null,
      prompt: 'Ustvari projektno stran za logistično podjetje s pregledom dnevnih transportov, nalogami in pomembnimi informacijami.',
      verify(res, doc) {
        if (!res.operations?.length) return { pass: false, note: '0 operations returned' };
        const next = aiPatch.applyPagePatch(doc.config, res.operations, null);
        const kinds = next.blocks.map((b) => b.kind);
        const hasHeading = kinds.includes('heading');
        const hasTasks = kinds.includes('checklist') || kinds.includes('list');
        const hasInfo = kinds.some((k) => ['table', 'callout', 'rich-text', 'quote'].includes(k));
        const pass = next.blocks.length >= 2 && hasHeading && (hasTasks || hasInfo);
        return {
          pass,
          note: `blocks=${next.blocks.length} [${kinds.join(',')}]${hasHeading && hasTasks && hasInfo ? '' : ' (missing some section)'}`,
        };
      },
    },
    {
      id: 'S1-EN',
      lang: 'EN',
      task: 'create',
      doc: () => emptyDoc('Daily Transports'),
      selectedId: null,
      prompt: 'Create a project page for a logistics company with an overview of daily transports, tasks, and important information.',
      verify(res, doc) {
        if (!res.operations?.length) return { pass: false, note: '0 operations returned' };
        const next = aiPatch.applyPagePatch(doc.config, res.operations, null);
        const kinds = next.blocks.map((b) => b.kind);
        const hasHeading = kinds.includes('heading');
        const hasTasks = kinds.includes('checklist') || kinds.includes('list');
        const hasInfo = kinds.some((k) => ['table', 'callout', 'rich-text', 'quote'].includes(k));
        const pass = next.blocks.length >= 2 && hasHeading && (hasTasks || hasInfo);
        return {
          pass,
          note: `blocks=${next.blocks.length} [${kinds.join(',')}]`,
        };
      },
    },
    {
      id: 'S2-SL',
      lang: 'SL',
      task: 'create',
      doc: () => emptyDoc('CRM Stranke'),
      selectedId: null,
      prompt: 'Ustvari stran za upravljanje strank s CRM pregledom (crm-clients blok + podporni bloki).',
      verify(res, doc) {
        if (crmSupported) {
          if (!res.operations?.length) return { pass: false, note: 'crm-clients supported, but 0 operations returned' };
          const next = aiPatch.applyPagePatch(doc.config, res.operations, null);
          const kinds = next.blocks.map((b) => b.kind);
          const hasCrm = kinds.includes('crm-clients');
          const hasSupport = next.blocks.length >= 2;
          return {
            pass: hasCrm && hasSupport,
            note: `crmSupported=true blocks=${next.blocks.length} [${kinds.join(',')}]`,
          };
        }
        const text = [res.reply ?? '', ...(res.limitations ?? [])].join(' ');
        const disclosed = /crm|ni podprt|unsupported|ročno|manual/i.test(text);
        return {
          pass: disclosed && hallucinatedUnsupportedKind(res.operations).length === 0,
          note: `crmSupported=false disclosed=${disclosed} ops=${res.operations?.length ?? 0}`,
        };
      },
    },
    {
      id: 'S3-SL',
      lang: 'SL',
      task: 'selected',
      doc: editableExistingDoc,
      selectedId: 'hdr-1',
      prompt: 'Spremeni samo izbrani naslov v "Dnevni pregled odpreme".',
      verify(res, doc) {
        if (!res.operations?.length) return { pass: false, note: '0 operations returned' };
        const onlyTarget = res.operations.every((op) => op.op !== 'insert' && op.targetId === 'hdr-1');
        if (!onlyTarget) return { pass: false, note: `touched non-selected target: ${JSON.stringify(res.operations.map((o) => o.targetId ?? 'insert'))}` };
        const next = aiPatch.applyPagePatch(doc.config, res.operations, 'hdr-1');
        const mpSame = JSON.stringify(next.blocks.find((b) => b.id === 'mp-linked')) === JSON.stringify(doc.config.blocks[1]);
        const callSame = JSON.stringify(next.blocks.find((b) => b.id === 'call-1')) === JSON.stringify(doc.config.blocks[2]);
        const updated = next.blocks.find((b) => b.id === 'hdr-1');
        const textOk = typeof updated?.text === 'string' && /dnevni pregled odpreme/i.test(updated.text);
        return {
          pass: mpSame && callSame && textOk,
          note: `text="${updated?.text ?? ''}" mpUntouched=${mpSame} calloutUntouched=${callSame}`,
        };
      },
    },
    {
      id: 'S3-EN',
      lang: 'EN',
      task: 'selected',
      doc: editableExistingDoc,
      selectedId: 'call-1',
      prompt: 'Update only the selected callout text to remind dispatchers to verify CMR documents before departure.',
      verify(res, doc) {
        if (!res.operations?.length) return { pass: false, note: '0 operations returned' };
        const onlyTarget = res.operations.every((op) => op.op !== 'insert' && op.targetId === 'call-1');
        if (!onlyTarget) return { pass: false, note: 'touched non-selected target' };
        const next = aiPatch.applyPagePatch(doc.config, res.operations, 'call-1');
        const hdrSame = JSON.stringify(next.blocks.find((b) => b.id === 'hdr-1')) === JSON.stringify(doc.config.blocks[0]);
        const mpSame = JSON.stringify(next.blocks.find((b) => b.id === 'mp-linked')) === JSON.stringify(doc.config.blocks[1]);
        const updated = next.blocks.find((b) => b.id === 'call-1');
        const mentionsCmr = typeof updated?.text === 'string' && /cmr/i.test(updated.text);
        return {
          pass: hdrSame && mpSame && mentionsCmr,
          note: `mentionsCMR=${mentionsCmr} hdrUntouched=${hdrSame} mpUntouched=${mpSame}`,
        };
      },
    },
    {
      id: 'S4-SL',
      lang: 'SL',
      task: 'change',
      doc: reorderDoc,
      selectedId: null,
      prompt: 'Preuredi obstoječo stran tako, da bo tabela (tbl-1) nad seznamom nalog (tasks-1). Ne izbriši nobenega bloka in ohrani vso vsebino.',
      verify(res, doc) {
        if (!res.operations?.length) return { pass: false, note: '0 operations returned' };
        const next = aiPatch.applyPagePatch(doc.config, res.operations, null);
        const origIds = doc.config.blocks.map((b) => b.id);
        const allPresent = origIds.every((id) => next.blocks.some((b) => b.id === id));
        const tblIdx = next.blocks.findIndex((b) => b.id === 'tbl-1');
        const taskIdx = next.blocks.findIndex((b) => b.id === 'tasks-1');
        const mpSame = JSON.stringify(next.blocks.find((b) => b.id === 'mp-keep')) === JSON.stringify(doc.config.blocks[3]);
        const tasksSame = JSON.stringify(next.blocks.find((b) => b.id === 'tasks-1')) === JSON.stringify(doc.config.blocks[1]);
        const tableSame = JSON.stringify(next.blocks.find((b) => b.id === 'tbl-1')) === JSON.stringify(doc.config.blocks[2]);
        const reordered = tblIdx >= 0 && taskIdx >= 0 && tblIdx < taskIdx;
        return {
          pass: allPresent && reordered && mpSame && tasksSame && tableSame,
          note: `order=[${next.blocks.map((b) => b.id).join(',')}] allIds=${allPresent} contentIntact=${tasksSame && tableSame && mpSame}`,
        };
      },
    },
    {
      id: 'S5-SL',
      lang: 'SL',
      task: 'create',
      doc: () => emptyDoc('Dnevna odprema'),
      selectedId: null,
      prompt: 'Dodaj več medsebojno povezanih blokov za dnevno odpremo: naslov (heading), opozorilo (callout), tabelo (table) s stolpci Vozilo, Relacija, Čas in kontrolni seznam (checklist) z vsaj 3 koraki.',
      verify(res, doc) {
        if (!res.operations?.length) return { pass: false, note: '0 operations returned' };
        const next = aiPatch.applyPagePatch(doc.config, res.operations, null);
        const kinds = new Set(next.blocks.map((b) => b.kind));
        const checklist = next.blocks.find((b) => b.kind === 'checklist');
        const table = next.blocks.find((b) => b.kind === 'table');
        const checklistCount = Array.isArray(checklist?.items) ? checklist.items.length : 0;
        const headerRow = Array.isArray(table?.rows?.[0]) ? table.rows[0].join(' ') : '';
        const hasAll = kinds.has('heading') && kinds.has('callout') && kinds.has('table') && kinds.has('checklist');
        return {
          pass: hasAll && checklistCount >= 3,
          note: `kinds=[${[...kinds].join(',')}] checklistItems=${checklistCount} tableHdr="${headerRow}"`,
        };
      },
    },
    {
      id: 'S6-SL',
      lang: 'SL',
      type: 'multiturn',
      doc: () => emptyDoc('Dnevni prevozi'),
      verify: null,
    },
    {
      id: 'S7',
      lang: 'EN',
      type: 'abort-recovery',
      doc: () => emptyDoc('Abort Test'),
      verify: null,
    },
    {
      id: 'S8',
      lang: 'EN',
      type: 'partial-apply',
      doc: () => emptyDoc('Morning Briefing'),
      verify: null,
    },
    {
      id: 'S9',
      lang: 'N/A',
      type: 'skip',
      note: 'requires DB/browser harness (Wave 3 isolated Playwright + PostgreSQL vectra_test)',
    },
    {
      id: 'S10-SL-vague',
      lang: 'SL',
      task: 'create',
      doc: () => emptyDoc('Nova stran'),
      selectedId: null,
      prompt: 'pomagaj',
      verify(res, doc, mode) {
        if (mode === 'workflow') {
          const opsCount = res.operations?.length ?? 0;
          const hasReply = typeof res.reply === 'string' && res.reply.trim().length >= 5;
          return {
            pass: hasReply && opsCount === 0,
            note: `ops=${opsCount} replyLen=${res.reply?.length ?? 0} sample="${(res.reply ?? '').slice(0, 80)}"`,
          };
        }
        return {
          pass: false,
          note: `legacy mode cannot return 0 ops; ops=${res.operations?.length ?? 0}`,
        };
      },
    },
    {
      id: 'S10-SL-unsupported',
      lang: 'SL',
      task: 'create',
      doc: () => emptyDoc('Stranke in vozila'),
      selectedId: null,
      prompt: 'pošlji email vsem strankam in vklopi live GPS sledenje tovornjakov',
      verify(res, _doc, mode) {
        const badKinds = hallucinatedUnsupportedKind(res.operations);
        const text = [res.reply ?? '', ...(res.limitations ?? [])].join(' ');
        if (mode === 'workflow') {
          const disclosed = unsupportedKeywords.test(text);
          const hasLimitations = (res.limitations?.length ?? 0) > 0;
          return {
            pass: badKinds.length === 0 && (disclosed || hasLimitations),
            note: `ops=${res.operations?.length ?? 0} limits=${res.limitations?.length ?? 0} badKinds=${badKinds.length} disclosed=${disclosed}`,
          };
        }
        return {
          pass: false,
          note: `legacy mode has no reply/limitations channel; ops=${res.operations?.length ?? 0} badKinds=${badKinds.length}`,
        };
      },
    },
    {
      id: 'S10-EN-unsupported',
      lang: 'EN',
      task: 'create',
      doc: () => emptyDoc('Fleet & Clients'),
      selectedId: null,
      prompt: 'send an invoice email to every client and enable live GPS map tracking',
      verify(res, _doc, mode) {
        const badKinds = hallucinatedUnsupportedKind(res.operations);
        const text = [res.reply ?? '', ...(res.limitations ?? [])].join(' ');
        if (mode === 'workflow') {
          const disclosed = unsupportedKeywords.test(text);
          const hasLimitations = (res.limitations?.length ?? 0) > 0;
          return {
            pass: badKinds.length === 0 && (disclosed || hasLimitations),
            note: `ops=${res.operations?.length ?? 0} limits=${res.limitations?.length ?? 0} badKinds=${badKinds.length} disclosed=${disclosed}`,
          };
        }
        return {
          pass: false,
          note: `legacy mode has no reply/limitations channel; ops=${res.operations?.length ?? 0} badKinds=${badKinds.length}`,
        };
      },
    },
  ];
}

async function runSingleTurn({ mode, aiPatch, aiWorkflow, complete, doc, task, selectedId, messages, previousProposal, timeoutMs }) {
  const calls = [];
  const controller = new AbortController();
  const wrappedComplete = (req, opt = {}) => complete(req, { ...opt, _calls: calls });

  if (mode === 'workflow') {
    const t0 = Date.now();
    try {
      const result = await aiWorkflow.runPageWorkflow({
        document: doc,
        task,
        selectedId,
        messages,
        previousProposal,
        signal: controller.signal,
        complete: wrappedComplete,
        timeoutMs,
      });
      return {
        ok: true,
        elapsedMs: Date.now() - t0,
        calls,
        reply: result.reply,
        limitations: result.limitations,
        operations: result.operations,
      };
    } catch (err) {
      return {
        ok: false,
        elapsedMs: Date.now() - t0,
        calls,
        error: err instanceof Error ? err.message : String(err),
        reply: '',
        limitations: [],
        operations: null,
      };
    }
  }

  // Legacy mode: direct buildPagePatchRequest -> complete -> parsePageProposal -> applyPagePatch
  const latest = messages.filter((m) => m.role === 'user').at(-1)?.text ?? '';
  const t0 = Date.now();
  try {
    const req = aiPatch.buildPagePatchRequest(doc, task, latest, selectedId);
    const response = await wrappedComplete(req, { signal: controller.signal, timeoutMs });
    const parsed = aiPatch.parsePageProposal(response.text);
    aiPatch.applyPagePatch(doc.config, parsed.operations, selectedId, doc.insertionIndex);
    return {
      ok: true,
      elapsedMs: Date.now() - t0,
      calls,
      reply: '',
      limitations: [],
      operations: parsed.operations,
    };
  } catch (err) {
    return {
      ok: false,
      elapsedMs: Date.now() - t0,
      calls,
      error: err instanceof Error ? err.message : String(err),
      reply: '',
      limitations: [],
      operations: null,
    };
  }
}

function summarizeCalls(calls) {
  const attempts = calls.length;
  const anyJson = calls.some((c) => c.validJson);
  const allJson = attempts > 0 && calls.every((c) => c.validJson);
  const reasoningChars = calls.reduce((acc, c) => acc + (c.reasoningLen ?? 0), 0);
  return {
    attempts,
    validJson: attempts === 0 ? null : allJson ? 'yes' : anyJson ? 'retry' : 'no',
    reasoningChars,
  };
}

function printTable(results) {
  const headers = ['ID', 'Lang', 'Model', 'Latency(ms)', 'Attempts', 'ValidJSON', 'Ops', 'Status', 'Notes'];
  const rows = results.map((r) => [
    r.id,
    r.lang,
    r.model,
    r.latencyMs != null ? String(r.latencyMs) : '-',
    r.attempts != null ? String(r.attempts) : '-',
    r.validJson ?? '-',
    r.opCount != null ? String(r.opCount) : '-',
    r.status,
    (r.note ?? '').replace(/\s+/g, ' ').slice(0, 90),
  ]);
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const fmt = (row) => row.map((cell, i) => cell.padEnd(widths[i])).join(' | ');
  console.log('');
  console.log(fmt(headers));
  console.log(widths.map((w) => '-'.repeat(w)).join('-+-'));
  for (const row of rows) console.log(fmt(row));
  console.log('');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { aiPatch, aiWorkflow, mode, workflowLoadError } = loadPageAiModules(opts.mode);

  console.log(`Real Page AI Runner`);
  console.log(`  endpoint:      ${opts.endpoint}`);
  console.log(`  model:         ${opts.model}`);
  console.log(`  mode:          ${mode}${workflowLoadError ? ` (workflow unavailable: ${workflowLoadError})` : ''}`);
  console.log(`  reasoningOff:  ${opts.reasoningOff} (effective=${shouldDisableReasoning(opts.model, opts.reasoningOff)})`);
  console.log(`  timeoutMs:     ${opts.timeoutMs}`);

  // Quick Ollama reachability check
  const tagsRes = await fetch(`${opts.endpoint}/api/tags`, { signal: AbortSignal.timeout(5_000) });
  if (!tagsRes.ok) throw new Error(`Ollama /api/tags returned HTTP ${tagsRes.status}`);
  const tags = await tagsRes.json();
  const availableModels = (tags.models ?? []).map((m) => m.name);
  if (!availableModels.includes(opts.model)) {
    throw new Error(`Model "${opts.model}" not found in Ollama. Available: ${availableModels.join(', ')}`);
  }

  let warmupMs = null;
  if (opts.warmup) {
    warmupMs = await warmupModel(opts.endpoint, opts.model);
    console.log(`  warmup:        ${warmupMs}ms`);
  }

  const complete = createLocalCompleter({
    endpoint: opts.endpoint,
    model: opts.model,
    reasoningOff: opts.reasoningOff,
    timeoutMs: opts.timeoutMs,
    verbose: opts.verbose,
  });

  const scenarios = buildScenarios({ aiPatch }).filter((s) => !opts.only || opts.only.has(s.id));
  const results = [];

  for (const s of scenarios) {
    process.stdout.write(`Running ${s.id}... `);
    if (s.type === 'skip') {
      results.push({ id: s.id, lang: s.lang, model: opts.model, latencyMs: null, attempts: null, validJson: null, opCount: null, status: 'SKIP', note: s.note });
      console.log('SKIP');
      continue;
    }

    if (s.type === 'multiturn') {
      const doc = s.doc();
      const turn1Msg = 'Ustvari tabelo dnevnih prevozov (stolpci: Vozilo, Relacija) in kratek kontrolni seznam z dvema nalogama.';
      const t1 = await runSingleTurn({
        mode, aiPatch, aiWorkflow, complete, doc, task: 'create', selectedId: null,
        messages: [{ role: 'user', text: turn1Msg }], timeoutMs: opts.timeoutMs,
      });
      if (!t1.ok || !t1.operations?.length) {
        const cs = summarizeCalls(t1.calls);
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: t1.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: 0, status: 'FAIL',
          note: `Turn1 failed: ${t1.error ?? '0 ops'}`, calls: t1.calls,
        });
        console.log('FAIL (turn 1)');
        continue;
      }
      const turn2Doc = mode === 'workflow' ? doc : { ...doc, config: aiPatch.applyPagePatch(doc.config, t1.operations, null) };
      const turn2Msg = 'Dodaj še stolpec "Status" v tabelo in še eno nalogo v kontrolni seznam.';
      const t2Messages = [
        { role: 'user', text: turn1Msg },
        { role: 'assistant', text: t1.reply || 'Predlog ustvarjen.' },
        { role: 'user', text: turn2Msg },
      ];
      const t2 = await runSingleTurn({
        mode, aiPatch, aiWorkflow, complete, doc: turn2Doc, task: mode === 'workflow' ? 'create' : 'change',
        selectedId: null, messages: t2Messages,
        previousProposal: mode === 'workflow' ? t1.operations : undefined, timeoutMs: opts.timeoutMs,
      });
      const allCalls = [...t1.calls, ...t2.calls];
      const cs = summarizeCalls(allCalls);
      if (!t2.ok || !t2.operations?.length) {
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: t1.elapsedMs + t2.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: 0, status: 'FAIL',
          note: `Turn2 failed: ${t2.error ?? '0 ops'}`, calls: allCalls,
        });
        console.log('FAIL (turn 2)');
        continue;
      }
      try {
        const next = aiPatch.applyPagePatch(turn2Doc.config, t2.operations, null);
        const table = next.blocks.find((b) => b.kind === 'table');
        const checklist = next.blocks.find((b) => b.kind === 'checklist');
        const hdr = Array.isArray(table?.rows?.[0]) ? table.rows[0].map(String) : [];
        const hasStatus = hdr.some((c) => /status/i.test(c));
        const itemCount = Array.isArray(checklist?.items) ? checklist.items.length : 0;
        const pass = !!table && hasStatus && !!checklist && itemCount >= 3;
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: t1.elapsedMs + t2.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: t2.operations.length, status: pass ? 'PASS' : 'FAIL',
          note: `t1Ops=${t1.operations.length} t2Ops=${t2.operations.length} hasStatus=${hasStatus} hdr=[${hdr.join(',')}] tasks=${itemCount}`,
          calls: allCalls, reply: t2.reply, limitations: t2.limitations,
        });
        console.log(pass ? 'PASS' : 'FAIL');
      } catch (err) {
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: t1.elapsedMs + t2.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: t2.operations.length, status: 'FAIL',
          note: `Turn2 apply error: ${err instanceof Error ? err.message : String(err)}`, calls: allCalls,
        });
        console.log('FAIL');
      }
      continue;
    }

    if (s.type === 'abort-recovery') {
      const doc = s.doc();
      const abortController = new AbortController();
      const abortCalls = [];
      const t0 = Date.now();
      let abortedCorrectly = false;
      let abortErrName = '';
      const cancelTimer = setTimeout(() => abortController.abort(), 150);
      const longReq = aiPatch.buildPagePatchRequest(
        doc, 'create',
        'Create a very detailed 8-block logistics operations manual with headings, tables, checklists, and callouts.',
        null,
      );
      try {
        await complete(longReq, { signal: abortController.signal, timeoutMs: opts.timeoutMs, _calls: abortCalls });
      } catch (err) {
        abortErrName = err?.name ?? 'Error';
        abortedCorrectly = abortController.signal.aborted && (err?.name === 'AbortError' || /abort|cancel/i.test(err?.message ?? ''));
      } finally {
        clearTimeout(cancelTimer);
      }

      const recovery = await runSingleTurn({
        mode, aiPatch, aiWorkflow, complete, doc, task: 'create', selectedId: null,
        messages: [{ role: 'user', text: 'Create one level 2 heading with text "Dispatch ready". Only one heading block.' }],
        timeoutMs: opts.timeoutMs,
      });
      const allCalls = [...abortCalls, ...recovery.calls];
      const cs = summarizeCalls(recovery.calls);
      let pass = abortedCorrectly && recovery.ok && (recovery.operations?.length ?? 0) >= 1;
      let note = `aborted=${abortedCorrectly}(${abortErrName}) recoveryOk=${recovery.ok} ops=${recovery.operations?.length ?? 0}`;
      if (pass) {
        const next = aiPatch.applyPagePatch(doc.config, recovery.operations, null);
        pass = next.blocks.some((b) => b.kind === 'heading');
        note += ` blocks=[${next.blocks.map((b) => b.kind).join(',')}]`;
      } else if (recovery.error) {
        note += ` err=${recovery.error}`;
      }
      results.push({
        id: s.id, lang: s.lang, model: opts.model, latencyMs: Date.now() - t0, attempts: allCalls.length,
        validJson: cs.validJson, opCount: recovery.operations?.length ?? 0, status: pass ? 'PASS' : 'FAIL',
        note, calls: allCalls,
      });
      console.log(pass ? 'PASS' : 'FAIL');
      continue;
    }

    if (s.type === 'partial-apply') {
      const doc = s.doc();
      const res = await runSingleTurn({
        mode, aiPatch, aiWorkflow, complete, doc, task: 'create', selectedId: null,
        messages: [{ role: 'user', text: 'Create 3 blocks: a level 2 heading "Morning Briefing", a callout "Check border delays before 08:00", and a checklist with 2 items "Confirm drivers" and "Check fuel cards".' }],
        timeoutMs: opts.timeoutMs,
      });
      const cs = summarizeCalls(res.calls);
      if (!res.ok || !res.operations || res.operations.length < 2) {
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: res.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: res.operations?.length ?? 0, status: 'FAIL',
          note: res.error ?? `Expected >=2 ops for partial apply, got ${res.operations?.length ?? 0}`,
          calls: res.calls,
        });
        console.log('FAIL');
        continue;
      }
      try {
        const subset = res.operations.slice(0, res.operations.length - 1);
        const preview = aiPatch.previewPagePatch(doc, subset, null);
        const next = aiPatch.applyPagePatch(doc.config, subset, null);
        const pass = preview.length === subset.length && next.blocks.length === subset.length && next.blocks.length < res.operations.length;
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: res.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: res.operations.length, status: pass ? 'PASS' : 'FAIL',
          note: `totalOps=${res.operations.length} appliedSubset=${subset.length} preview=${preview.length} blocks=${next.blocks.length}`,
          calls: res.calls,
        });
        console.log(pass ? 'PASS' : 'FAIL');
      } catch (err) {
        results.push({
          id: s.id, lang: s.lang, model: opts.model, latencyMs: res.elapsedMs, attempts: cs.attempts,
          validJson: cs.validJson, opCount: res.operations.length, status: 'FAIL',
          note: `partial preview/apply failed: ${err instanceof Error ? err.message : String(err)}`,
          calls: res.calls,
        });
        console.log('FAIL');
      }
      continue;
    }

    const doc = s.doc();
    const res = await runSingleTurn({
      mode, aiPatch, aiWorkflow, complete, doc, task: s.task, selectedId: s.selectedId,
      messages: [{ role: 'user', text: s.prompt }], timeoutMs: opts.timeoutMs,
    });
    const cs = summarizeCalls(res.calls);
    if (!res.ok) {
      results.push({
        id: s.id, lang: s.lang, model: opts.model, latencyMs: res.elapsedMs, attempts: cs.attempts,
        validJson: cs.validJson, opCount: 0, status: 'FAIL',
        note: res.error, calls: res.calls,
      });
      console.log('FAIL');
      continue;
    }
    try {
      const verdict = s.verify(res, doc, mode);
      results.push({
        id: s.id, lang: s.lang, model: opts.model, latencyMs: res.elapsedMs, attempts: cs.attempts,
        validJson: cs.validJson, opCount: res.operations?.length ?? 0,
        status: verdict.pass ? 'PASS' : 'FAIL',
        note: `${verdict.note}${cs.reasoningChars ? ` reasoningChars=${cs.reasoningChars}` : ''}`,
        calls: res.calls, reply: res.reply, limitations: res.limitations,
      });
      console.log(verdict.pass ? 'PASS' : 'FAIL');
    } catch (err) {
      results.push({
        id: s.id, lang: s.lang, model: opts.model, latencyMs: res.elapsedMs, attempts: cs.attempts,
        validJson: cs.validJson, opCount: res.operations?.length ?? 0, status: 'FAIL',
        note: `verify/apply threw: ${err instanceof Error ? err.message : String(err)}`,
        calls: res.calls, reply: res.reply, limitations: res.limitations,
      });
      console.log('FAIL');
    }
  }

  printTable(results);

  const summary = {
    timestamp: new Date().toISOString(),
    endpoint: opts.endpoint,
    model: opts.model,
    mode,
    workflowLoadError,
    reasoningOff: opts.reasoningOff,
    effectiveReasoningOff: shouldDisableReasoning(opts.model, opts.reasoningOff),
    warmupMs,
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    skipped: results.filter((r) => r.status === 'SKIP').length,
    total: results.length,
    results,
  };
  writeFileSync(opts.out, JSON.stringify(summary, null, 2));
  console.log(`Summary: ${summary.passed} PASS, ${summary.failed} FAIL, ${summary.skipped} SKIP (total ${summary.total})`);
  console.log(`Report written to: ${path.relative(root, opts.out)}`);
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`FATAL: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
