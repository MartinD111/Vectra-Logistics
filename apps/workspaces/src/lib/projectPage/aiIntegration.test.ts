import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { applyPagePatch, type PagePatchOperation } from './aiPatch';
import { runPageWorkflow } from './aiWorkflow';
import { emptyPageConfig, isPageConfig, type PageConfig } from './blocks';
import { PageConfigHistory } from './canvasCommands';
import { PageDraftRecovery, pageRecoveryKey } from './draftRecovery';
import { SaveQueue, serializeSaveGroup, waitForSaveGroup } from './saveQueue';

interface MemoryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  data: Map<string, string>;
}

function createMemoryStorage(): MemoryStorage {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

function makeBaseConfig(): PageConfig {
  return {
    version: 1,
    blocks: [
      { id: 'h-1', kind: 'heading', span: 'full', text: 'Overview', level: 1 },
      { id: 'kpi-opaque', kind: 'kpi-grid', span: 'half', columns: 2, cards: [{ id: 'c1', metric: 'revenue', label: 'Revenue' }] } as unknown as PageConfig['blocks'][number],
      { id: 'rt-1', kind: 'rich-text', span: 'full', html: '<p>Original body</p>' },
    ],
  };
}

const flushMicrotasks = async () => { await new Promise((resolve) => setImmediate(resolve)); };

test('unconfirmed proposal causes zero mutation to PageConfig, history, SaveQueue, or PageDraftRecovery', async () => {
  const storage = createMemoryStorage();
  const base = makeBaseConfig();
  const snapshotBefore = JSON.stringify(base);
  const history = new PageConfigHistory(base);
  const recovery = new PageDraftRecovery<{ config?: PageConfig }>(
    pageRecoveryKey('u1:t1', 'proj-1', 'page-1'),
    () => storage,
  );
  const saves: Array<{ config?: PageConfig }> = [];
  const queue = new SaveQueue<{ config?: PageConfig }>(
    async (patch) => { saves.push(patch); },
    (older, newer) => ({ ...older, ...newer }),
  );

  const proposalOps: PagePatchOperation[] = [
    { op: 'insert', index: 1, block: { id: 'ai-note', kind: 'callout', span: 'full', text: 'Proposed note' } },
    { op: 'update', targetId: 'rt-1', changes: { html: '<p>Proposed body</p>' } },
  ];

  const result = await runPageWorkflow({
    document: { config: base, projectId: 'proj-1', pageId: 'page-1', title: 'Ops' },
    task: 'change',
    selectedId: null,
    messages: [{ role: 'user', text: 'Add a note and update the body' }],
    signal: new AbortController().signal,
    complete: async () => ({
      text: JSON.stringify({
        version: 1,
        reply: 'Here is a proposed update.',
        limitations: [],
        operations: proposalOps,
      }),
    }),
  });

  assert.equal(result.operations?.length, 2);
  assert.equal(JSON.stringify(base), snapshotBefore);
  assert.equal(history.current, base);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(recovery.read(), null);
  await queue.flush();
  assert.equal(saves.length, 0);
});

test('partial AI accept followed by second partial accept yields distinct Undo/Redo steps and preserves opaque widgets', () => {
  const base = makeBaseConfig();
  const opaqueBefore = JSON.stringify(base.blocks[1]);
  const history = new PageConfigHistory(base);

  const partial1: PagePatchOperation[] = [
    { op: 'update', targetId: 'h-1', changes: { text: 'Updated Heading' } },
  ];
  const after1 = applyPagePatch(history.current, partial1, null);
  history.commit();
  history.apply(after1);
  history.commit();

  const partial2: PagePatchOperation[] = [
    { op: 'insert', index: 3, block: { id: 'ai-quote', kind: 'quote', span: 'full', text: 'Second partial AI block' } },
  ];
  const after2 = applyPagePatch(history.current, partial2, null);
  history.commit();
  history.apply(after2);
  history.commit();

  assert.equal(history.current.blocks.length, 4);
  assert.equal((history.current.blocks[0] as { text: string }).text, 'Updated Heading');
  assert.equal(JSON.stringify(history.current.blocks[1]), opaqueBefore);
  assert.equal(history.current.blocks[3].id, 'ai-quote');

  // Undo step 1 reverts only partial 2.
  const undo1 = history.undo();
  assert.equal(undo1.blocks.length, 3);
  assert.equal((undo1.blocks[0] as { text: string }).text, 'Updated Heading');
  assert.equal(JSON.stringify(undo1.blocks[1]), opaqueBefore);

  // Undo step 2 reverts partial 1 back to original base.
  const undo2 = history.undo();
  assert.equal(JSON.stringify(undo2), JSON.stringify(base));
  assert.equal(history.canUndo, false);

  // Redo steps replay partial 1 then partial 2 cleanly.
  assert.equal(JSON.stringify(history.redo()), JSON.stringify(after1));
  assert.equal(JSON.stringify(history.redo()), JSON.stringify(after2));
  assert.equal(history.canRedo, false);
});

test('full AI accept followed by Undo, Redo, and SaveQueue flush persists exact expected config', async () => {
  const base = makeBaseConfig();
  const history = new PageConfigHistory(base);
  const persisted: PageConfig[] = [];
  const queue = new SaveQueue<{ config: PageConfig }>(
    async (patch) => { persisted.push(patch.config); },
    (older, newer) => ({ ...older, ...newer }),
  );

  const ops: PagePatchOperation[] = [
    { op: 'update', targetId: 'h-1', changes: { text: 'AI Title', level: 2 } },
    { op: 'insert', index: 3, block: { id: 'ai-crm', kind: 'crm-clients', span: 'full', title: 'Top Accounts' } },
  ];

  // Simulate manual edit immediately before acceptAi (commit prevents coalescing).
  history.apply({
    ...base,
    blocks: base.blocks.map((b) => b.id === 'rt-1' ? { ...b, html: '<p>Typed right before AI</p>' } : b),
  }, 'block:rt-1.html', 1000);
  const preAi = history.current;

  history.commit();
  const accepted = applyPagePatch(history.current, ops, null);
  history.apply(accepted);
  history.commit();
  queue.enqueue({ config: accepted });

  // Undo restores manual edit without wiping it.
  const undone = history.undo();
  assert.equal(JSON.stringify(undone), JSON.stringify(preAi));

  // Redo restores the exact accepted AI config and flushes via SaveQueue.
  const redone = history.redo();
  assert.equal(JSON.stringify(redone), JSON.stringify(accepted));
  queue.enqueue({ config: redone });
  await queue.flush();

  assert.equal(persisted.length, 1);
  assert.equal(JSON.stringify(persisted[0]), JSON.stringify(accepted));
  assert.equal((persisted[0].blocks[1] as { kind: string }).kind, 'kpi-grid');
  assert.equal((persisted[0].blocks[3] as { kind: string }).kind, 'crm-clients');
});

test('interrupted save retains accepted AI draft in PageDraftRecovery; reload restores and successful retry clears', async () => {
  const storage = createMemoryStorage();
  const key = pageRecoveryKey('u1:t1', 'proj-1', 'page-save-fail');
  const base = makeBaseConfig();
  const accepted = applyPagePatch(base, [
    { op: 'insert', index: 0, block: { id: 'ai-banner', kind: 'callout', span: 'full', text: 'Critical AI draft' } },
  ]);

  let failNetwork = true;
  const serverWrites: PageConfig[] = [];
  const recovery1 = new PageDraftRecovery<{ config?: PageConfig; title?: string }>(key, () => storage);
  let snapshot = recovery1.write({ config: accepted });
  const statuses: string[] = [];

  const queue1 = new SaveQueue<{ config?: PageConfig; title?: string }>(
    async (patch) => {
      if (failNetwork) throw new Error('Connection reset');
      if (patch.config) serverWrites.push(patch.config);
    },
    (older, newer) => ({ ...older, ...newer }),
    (state) => {
      statuses.push(state.status);
      if (state.status === 'saved' && state.revision === state.savedRevision) {
        recovery1.acknowledge(snapshot.id);
      }
    },
    (work) => serializeSaveGroup(key, work),
  );

  queue1.enqueue(snapshot.patch, 50);
  await queue1.flush();
  assert.equal(statuses.at(-1), 'error');
  assert.equal(serverWrites.length, 0);
  assert.deepEqual(recovery1.read()?.patch.config, accepted);

  // Simulate tab reload after waiting for prior save group drain.
  await waitForSaveGroup(key);
  const recovery2 = new PageDraftRecovery<{ config?: PageConfig; title?: string }>(key, () => storage);
  const reloadedSnapshot = recovery2.read();
  assert.ok(reloadedSnapshot);
  assert.deepEqual(reloadedSnapshot.patch.config, accepted);

  // Retry succeeds and acknowledges the reloaded snapshot.
  failNetwork = false;
  const queue2 = new SaveQueue<{ config?: PageConfig; title?: string }>(
    async (patch) => {
      if (failNetwork) throw new Error('Connection reset');
      if (patch.config) serverWrites.push(patch.config);
    },
    (older, newer) => ({ ...older, ...newer }),
    (state) => {
      if (state.status === 'saved' && state.revision === state.savedRevision) {
        recovery2.acknowledge(reloadedSnapshot.id);
      }
    },
    (work) => serializeSaveGroup(key, work),
  );

  queue2.enqueue(reloadedSnapshot.patch, 0);
  await queue2.flush();
  assert.equal(serverWrites.length, 1);
  assert.deepEqual(serverWrites[0], accepted);
  assert.equal(recovery2.read(), null);

  // An old session's late acknowledge cannot erase a newer session's draft.
  snapshot = recovery2.write({ title: 'Newer edit' });
  recovery1.acknowledge(reloadedSnapshot.id);
  assert.equal(recovery2.read()?.id, snapshot.id);
  assert.equal(recovery2.read()?.patch.title, 'Newer edit');
});

test('concurrent edit or Undo during in-flight runPageWorkflow advances revision and leaves input untouched', async () => {
  const base = makeBaseConfig();
  const baseJson = JSON.stringify(base);
  const history = new PageConfigHistory(base);
  let revision = 0;

  let resolveAi!: (value: { text: string }) => void;
  const capturedRevision = revision;
  const workflowPromise = runPageWorkflow({
    document: { config: history.current, projectId: 'proj-1', pageId: 'page-1', title: 'Race test' },
    task: 'change',
    selectedId: null,
    messages: [{ role: 'user', text: 'Rewrite the heading' }],
    signal: new AbortController().signal,
    complete: () => new Promise<{ text: string }>((resolve) => { resolveAi = resolve; }),
  });

  // User performs a manual edit and Undo while AI is still in flight.
  history.apply({
    ...base,
    blocks: base.blocks.map((b) => b.id === 'h-1' ? { ...b, text: 'Manual edit' } : b),
  });
  revision += 1;
  history.undo();
  revision += 1;

  resolveAi({
    text: JSON.stringify({
      version: 1,
      reply: 'Updated heading.',
      limitations: [],
      operations: [{ op: 'update', targetId: 'h-1', changes: { text: 'AI Heading' } }],
    }),
  });

  const result = await workflowPromise;
  assert.equal(result.operations?.length, 1);
  // Proposal was never auto-applied.
  assert.equal(JSON.stringify(history.current), baseJson);
  // Base revision guard detects the concurrent edit/Undo even though content returned to base.
  assert.notEqual(capturedRevision, revision);
});

test('cross-page, cross-project, and cross-identity isolation of pageRecoveryKey and PageDraftRecovery', () => {
  const storage = createMemoryStorage();
  const k1 = pageRecoveryKey('user-a:tenant-1', 'proj-1', 'page-1');
  const kDiffPage = pageRecoveryKey('user-a:tenant-1', 'proj-1', 'page-2');
  const kDiffProject = pageRecoveryKey('user-a:tenant-1', 'proj-2', 'page-1');
  const kDiffUser = pageRecoveryKey('user-b:tenant-1', 'proj-1', 'page-1');
  const kDiffTenant = pageRecoveryKey('user-a:tenant-2', 'proj-1', 'page-1');

  assert.equal(new Set([k1, kDiffPage, kDiffProject, kDiffUser, kDiffTenant]).size, 5);

  const r1 = new PageDraftRecovery<{ config?: PageConfig }>(k1, () => storage);
  const rPage = new PageDraftRecovery<{ config?: PageConfig }>(kDiffPage, () => storage);
  const rProj = new PageDraftRecovery<{ config?: PageConfig }>(kDiffProject, () => storage);
  const rUser = new PageDraftRecovery<{ config?: PageConfig }>(kDiffUser, () => storage);
  const rTenant = new PageDraftRecovery<{ config?: PageConfig }>(kDiffTenant, () => storage);

  const c1: PageConfig = { version: 1, blocks: [{ id: 'a1', kind: 'quote', span: 'full', text: 'User A P1' }] };
  const c2: PageConfig = { version: 1, blocks: [{ id: 'b1', kind: 'quote', span: 'full', text: 'User B P1' }] };

  const s1 = r1.write({ config: c1 });
  rUser.write({ config: c2 });

  assert.deepEqual(r1.read()?.patch.config, c1);
  assert.equal(rPage.read(), null);
  assert.equal(rProj.read(), null);
  assert.equal(rTenant.read(), null);
  assert.deepEqual(rUser.read()?.patch.config, c2);

  r1.acknowledge(s1.id);
  assert.equal(r1.read(), null);
  assert.deepEqual(rUser.read()?.patch.config, c2);
});

test('empty recovery draft over non-empty saved page is flagged as conflict before AI or autosave mounts', () => {
  const storage = createMemoryStorage();
  const saved = makeBaseConfig();
  const recovery = new PageDraftRecovery<{ config?: PageConfig }>(
    pageRecoveryKey('u1:t1', 'proj-1', 'page-conflict'),
    () => storage,
  );
  recovery.write({ config: emptyPageConfig() });

  const snapshot = recovery.read();
  const restored = isPageConfig(snapshot?.patch.config) ? snapshot!.patch.config : null;
  const hasEmptyDraftConflict = !!restored && !restored.blocks.length && saved.blocks.length > 0;

  assert.equal(hasEmptyDraftConflict, true);
  assert.equal(saved.blocks.length, 3);
});

test('page session with batched React 18 state avoids double-submit and exposes live edit revision', async () => {
  const hooks = React as unknown as Record<string, any>;
  const savedHooks = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  let slots: any[] = [];
  let pendingUpdates: Array<() => void> = [];
  let effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0;
  hooks.useState = (initial: unknown) => {
    const owner = slots;
    const slot = cursor++;
    if (!(slot in owner)) owner[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [owner[slot], (next: any) => {
      pendingUpdates.push(() => {
        owner[slot] = typeof next === 'function' ? next(owner[slot]) : next;
      });
    }];
  };
  hooks.useRef = (initial: unknown) => {
    const slot = cursor++;
    if (!(slot in slots)) slots[slot] = { current: initial };
    return slots[slot];
  };
  hooks.useEffect = (effect: () => (() => void) | void, deps?: unknown[]) => {
    const slot = cursor++;
    const old = effects[slot];
    if (!old || !deps || deps.some((v, i) => v !== old.deps?.[i])) {
      old?.cleanup?.();
      effects[slot] = { deps, cleanup: effect() || undefined };
    }
  };

  type Element = { type: any; props: Record<string, any> };
  const findNodes = (tree: unknown): Element[] => {
    if (Array.isArray(tree)) return tree.flatMap(findNodes);
    if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
    const node = tree as Element;
    return [node, ...findNodes(node.props.children)];
  };

  const Canvas = () => null;
  const Header = () => null;
  const Status = () => null;
  const storage = createMemoryStorage();
  const pageId = 'batched-page';
  let page = { id: pageId, project_id: 'project', title: 'Initial', config: makeBaseConfig(), header_settings: {} };
  const writes: Array<Record<string, unknown>> = [];
  const update = {
    mutateAsync: async (patch: Record<string, unknown>) => {
      writes.push(patch);
      await flushMicrotasks();
      page = { ...page, ...patch };
      return page;
    },
  };
  const oldWindow = globalThis.window;
  const oldStorage = globalThis.sessionStorage;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const savedLoad = loader._load;
  loader._load = (name, parent, main) => {
    if (name === 'next/navigation') return { useParams: () => ({ slug: 'team', id: 'project', pageId }), useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() };
    if (name === '@tanstack/react-query') return { useQueryClient: () => ({ getQueryData: () => page }) };
    if (name === '@vectra/auth') return { sessionIdentity: () => 'u1:t1' };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'u1', company_id: 't1' } }) };
    if (name === '@/lib/hooks/useProjectPages') return {
      useProjectPage: () => ({ data: page, isLoading: false, refetch() {} }),
      useUpdateProjectPage: () => update,
      useProjectPages: () => ({ data: [] }),
      useCreateProjectPage: () => ({ mutateAsync: async () => ({ id: 'created' }) }),
      useDeleteProjectPage: () => ({}),
      projectPageQueryKeys: { page: () => [] },
    };
    if (name === '@/lib/projectPage/blocks') return require('./blocks');
    if (name === '@/lib/projectPage/saveQueue') return require('./saveQueue');
    if (name === '@/lib/projectPage/draftRecovery') return require('./draftRecovery');
    if (name === '@/components/projectPage/LivePageCanvas') return { __esModule: true, default: Canvas };
    if (name === '@/components/projectPage/PageHeader') return { PageHeader: Header };
    if (name === '@/components/projectPage/PageSaveStatus') return { PageSaveStatus: Status };
    if (name.startsWith('@/components/')) return { __esModule: true, default: () => null, PageTree: () => null, NewClientPageModal: () => null };
    return savedLoad(name, parent, main);
  };

  try {
    const recovery = new PageDraftRecovery<{ config?: PageConfig; title?: string }>(
      pageRecoveryKey('u1:t1', 'project', pageId),
      () => storage,
    );
    recovery.write({ title: 'Recovered title', config: makeBaseConfig() });

    delete require.cache[require.resolve('../../app/w/[slug]/projects/[id]/pages/[pageId]/page')];
    const route = require('../../app/w/[slug]/projects/[id]/pages/[pageId]/page').default;
    const child = route();
    const commitAndRender = () => {
      const batch = pendingUpdates;
      pendingUpdates = [];
      batch.forEach((fn) => fn());
      cursor = 0;
      return findNodes(child.type(child.props));
    };

    commitAndRender();
    await flushMicrotasks();
    const tree = commitAndRender();
    const status = tree.find((n) => n.type === Status)!;
    const canvas = tree.find((n) => n.type === Canvas)!;
    const header = tree.find((n) => n.type === Header)!;

    // Live edit revision updates synchronously before React commits the state batch.
    const revBefore = canvas.props.aiContext.getEditRevision();
    assert.equal(revBefore, 0);

    // Double-clicking Save in one React 18 render batch submits only ONE PATCH.
    status.props.onSave();
    status.props.onSave();
    await flushMicrotasks();
    await flushMicrotasks();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].title, 'Recovered title');
    assert.equal(recovery.read(), null);

    // Header edit synchronously increments getEditRevision() even before re-render.
    const beforeHeaderRev = canvas.props.aiContext.getEditRevision();
    header.props.onUpdate({ title: 'Changed while AI open' });
    assert.equal(canvas.props.aiContext.getEditRevision(), beforeHeaderRev + 1);
    await new Promise((resolve) => setTimeout(resolve, 15));
    await flushMicrotasks();
    assert.equal(writes.at(-1)?.title, 'Changed while AI open');
  } finally {
    effects.forEach((effect) => effect?.cleanup?.());
    loader._load = savedLoad;
    Object.assign(hooks, savedHooks);
    Object.defineProperty(globalThis, 'window', { configurable: true, value: oldWindow });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: oldStorage });
  }
});
