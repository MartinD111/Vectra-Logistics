import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { PageDraftRecovery, pageRecoveryKey } from './draftRecovery';
import { emptyPageConfig, type PageConfig } from './blocks';

type Element = { type: any; props: Record<string, any> };
function nodes(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element; return [node, ...nodes(node.props.children)];
}
function setup(pageId: string) {
  const hooks = React as unknown as Record<string, any>;
  const savedHooks = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect };
  let slots: any[] = [], effects: { deps?: unknown[]; cleanup?: () => void }[] = [], cursor = 0;
  hooks.useState = (initial: unknown) => { const owner = slots, slot = cursor++; if (!(slot in owner)) owner[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial; return [owner[slot], (next: any) => { owner[slot] = typeof next === 'function' ? next(owner[slot]) : next; }]; };
  hooks.useRef = (initial: unknown) => { const slot = cursor++; if (!(slot in slots)) slots[slot] = { current: initial }; return slots[slot]; };
  hooks.useEffect = (effect: () => (() => void) | void, deps?: unknown[]) => { const slot = cursor++, old = effects[slot]; if (!old || !deps || deps.some((v, i) => v !== old.deps?.[i])) { old?.cleanup?.(); effects[slot] = { deps, cleanup: effect() || undefined }; } };
  const Canvas = () => null, Header = () => null, Status = () => null;
  let page = { id: pageId, project_id: 'project', title: 'Saved title', config: emptyPageConfig(), header_settings: {} };
  let cached: typeof page | undefined;
  const qc = { getQueryData: () => cached ?? page };
  const links: string[] = [];
  let retries = 0;
  const query: { isPending?: boolean; isFetching?: boolean; isPaused?: boolean; error?: Error | null } = {};
  let failing = false;
  const writes: any[] = [];
  const update = { mutateAsync: async (patch: any) => { writes.push(patch); if (failing) throw new Error('offline'); page = { ...page, ...patch }; return page; } };
  const storageData = new Map<string, string>();
  const storage = { getItem: (key: string) => storageData.get(key) ?? null, setItem: (key: string, value: string) => { storageData.set(key, value); }, removeItem: (key: string) => { storageData.delete(key); } };
  const oldWindow = globalThis.window, oldStorage = globalThis.sessionStorage;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown }, savedLoad = loader._load;
  loader._load = (name, parent, main) => {
    if (name === 'next/navigation') return { useParams: () => ({ slug: 'test-team', id: 'project', pageId }), useRouter: () => ({ push(path: string) { links.push(path); } }), useSearchParams: () => new URLSearchParams('ai=1') };
    if (name === '@tanstack/react-query') return { useQueryClient: () => qc };
    if (name === '@vectra/auth') return { sessionIdentity: () => 'test-user:tenant' };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'test-user', company_id: 'tenant' } }) };
    if (name === '@/lib/hooks/useProjectPages') return {
      useProjectPage: () => ({ data: page, isLoading: false, ...query, refetch() { retries++; } }), useUpdateProjectPage: () => update, useProjectPages: () => ({ data: [] }),
      useCreateProjectPage: () => ({ mutateAsync: async () => ({ id: 'created' }) }), useDeleteProjectPage: () => ({}), projectPageQueryKeys: { page: () => [] },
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
  delete require.cache[require.resolve('../../app/w/[slug]/projects/[id]/pages/[pageId]/page')];
  const route = require('../../app/w/[slug]/projects/[id]/pages/[pageId]/page').default;
  let child = route();
  const render = () => { cursor = 0; return nodes(child.type(child.props)); };
  const cleanup = () => effects.forEach(effect => effect?.cleanup?.());
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); };
  return { render, Canvas, Header, Status, writes, flush, links, query, retries: () => retries,
    mismatchId(cacheOnly: boolean) {
      const wrong = { ...page, id: 'another-page' };
      if (cacheOnly) cached = wrong;
      else page = wrong;
    },
    setServerConfig(config: PageConfig) { page = { ...page, config }; },
    failing(value: boolean) { failing = value; }, mismatch() { page = { ...page, project_id: 'other-project' }; },
    recovery: new PageDraftRecovery<{ config?: PageConfig; title?: string }>(pageRecoveryKey('test-user:tenant', 'project', pageId), () => storage),
    async remount() { cleanup(); await flush(); slots = []; effects = []; child = route(); render(); await flush(); },
    restore() { cleanup(); loader._load = savedLoad; Object.assign(hooks, savedHooks); Object.defineProperty(globalThis, 'window', { configurable: true, value: oldWindow }); Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: oldStorage }); },
  };
}

test('actual page session restores failed-save content and merges recovered header/content on retry', async () => {
  const s = setup('route-recovery');
  try {
    s.render(); await s.flush();
    const config: PageConfig = { version: 1, blocks: [{ id: 'accepted', kind: 'heading', span: 'full', text: 'Accepted AI and manual edit', level: 2 }] };
    s.failing(true);
    s.render().find(n => n.type === s.Canvas)!.props.onChange(config);
    s.render().find(n => n.type === s.Status)!.props.onSave(); await s.flush();
    assert.deepEqual(s.recovery.read()?.patch.config, config);
    await s.remount();
    assert.deepEqual(s.render().find(n => n.type === s.Canvas)!.props.config, config);
    assert.equal(s.render().find(n => n.type === s.Canvas)!.props.aiContext.initiallyOpen, true);
    assert.equal(s.render().find(n => n.type === s.Status)!.props.recovered, true);
    s.failing(false);
    s.render().find(n => n.type === s.Header)!.props.onUpdate({ title: 'Recovered then renamed' });
    s.render().find(n => n.type === s.Status)!.props.onSave(); await s.flush();
    assert.deepEqual(s.writes.at(-1).config, config);
    assert.equal(s.writes.at(-1).title, 'Recovered then renamed');
    assert.equal(s.recovery.read(), null);
    await s.remount();
    assert.deepEqual(s.render().find(n => n.type === s.Canvas)!.props.config, config);
    assert.equal(s.render().find(n => n.type === s.Header)!.props.page.title, 'Recovered then renamed');
  } finally { s.restore(); }
});

test('recovered draft waits for review and repeated save gestures submit one snapshot', async () => {
  const s = setup('route-explicit-recovery');
  try {
    s.recovery.write({ title: 'Review before saving', config: emptyPageConfig() });
    s.render(); await s.flush();
    const status = s.render().find(n => n.type === s.Status)!;
    assert.equal(status.props.recovered, true);
    assert.equal(s.writes.length, 0);
    status.props.onSave(); status.props.onSave();
    await s.flush();
    assert.equal(s.writes.length, 1);
    assert.equal(s.writes[0].title, 'Review before saving');
    assert.equal(s.recovery.read(), null);
  } finally { s.restore(); }
});

test('page save shortcut consumes Ctrl/Meta+S, ignores composition and preserves retry content', async () => {
  const s = setup('route-keyboard-save');
  try {
    s.render(); await s.flush();
    s.failing(true);
    const config: PageConfig = { version: 1, blocks: [{ id: 'key', kind: 'quote', span: 'full', text: 'Keyboard draft' }] };
    s.render().find(n => n.type === s.Canvas)!.props.onChange(config);
    let prevented = 0;
    const event = { key: 's', ctrlKey: true, metaKey: false, altKey: false, nativeEvent: { isComposing: false }, preventDefault() { prevented++; }, stopPropagation() {} };
    const shortcut = () => s.render().find(n => n.props.onKeyDown)!.props.onKeyDown;
    shortcut()({ ...event, nativeEvent: { isComposing: true } });
    assert.equal(prevented, 0); assert.equal(s.writes.length, 0);
    shortcut()(event); await s.flush();
    assert.equal(prevented, 1);
    assert.equal(s.render().find(n => n.type === s.Status)!.props.state.status, 'error');
    assert.deepEqual(s.recovery.read()?.patch.config, config);
    s.failing(false);
    shortcut()({ ...event, ctrlKey: false, metaKey: true }); await s.flush();
    assert.equal(prevented, 2);
    assert.deepEqual(s.writes.at(-1).config, config);
    assert.equal(s.recovery.read(), null);
    let refocused = 0;
    shortcut()({ ...event, target: { matches: () => true, isConnected: true,
      blur() { s.render().find(n => n.type === s.Header)!.props.onUpdate({ title: 'Still-focused title' }); },
      focus() { refocused++; },
    } });
    await s.flush();
    assert.equal(s.writes.at(-1).title, 'Still-focused title');
    assert.equal(refocused, 1);
  } finally { s.restore(); }
});

test('wrong-project page is refused before recovery, canvas or AI context is exposed', async () => {
  const s = setup('route-mismatch');
  try {
    s.mismatch(); const tree = s.render(); await s.flush();
    assert.ok(tree.some(n => n.props.children === 'Page not found in this project.'));
    assert.equal(tree.filter(n => n.type === s.Canvas).length, 0);
    assert.equal(s.writes.length, 0);
  } finally { s.restore(); }
});

test('a different page in the project is refused before and after the save queue drains', async () => {
  for (const cacheOnly of [false, true]) {
    const s = setup('wrong-page');
    try {
      s.recovery.write({ title: 'Private draft' });
      s.mismatchId(cacheOnly);
      s.render(); await s.flush();
      const tree = s.render();
      assert.ok(tree.some(n => n.props.children === 'Page not found in this project.'));
      assert.ok(!tree.some(n => n.type === s.Canvas || n.type === s.Header || n.props.children === 'Retry loading'));
      assert.equal(s.recovery.read()?.patch.title, 'Private draft');
      assert.equal(s.writes.length, 0);
    } finally { s.restore(); }
  }
});

test('pending and offline pages offer project navigation without opening a stale AI context', async () => {
  const s = setup('pending-offline');
  try {
    s.query.isPending = true;
    for (const paused of [false, true]) {
      s.query.isPaused = paused;
      s.render(); await s.flush();
      const tree = s.render();
      assert.ok(tree.some(n => n.props.href === '/w/test-team/projects/project'));
      assert.ok(tree.some(n => n.props.role === (paused ? 'alert' : 'status')));
      assert.equal(tree.some(n => n.props.children === 'Retry loading'), paused);
      assert.ok(!tree.some(n => n.type === s.Canvas || n.type === s.Header));
    }
    assert.equal(s.writes.length, 0);
  } finally { s.restore(); }
});

test('opening a cached page waits for a successful refresh and retries transient failures without writes', async () => {
  const s = setup('refresh-retry');
  try {
    s.query.isFetching = true;
    assert.ok(s.render().some(n => n.props.role === 'status'));
    await s.flush();
    s.query.isFetching = false;
    s.query.error = new Error('failed GET');
    let tree = s.render();
    assert.ok(tree.some(n => n.props.role === 'alert'));
    assert.ok(tree.some(n => n.props.href === '/w/test-team/projects/project'));
    tree.find(n => n.props.children === 'Retry loading')!.props.onClick();
    assert.equal(s.retries(), 1);
    s.query.isFetching = true;
    const pending = s.render().find(n => n.props.children === 'Retry loading')!;
    assert.equal(pending.props['aria-disabled'], true);
    pending.props.onClick();
    assert.equal(s.retries(), 1);
    await s.flush();
    assert.ok(!s.render().some(n => n.type === s.Canvas));
    s.query.isFetching = false;
    const config: PageConfig = { version: 1, blocks: [{ id: 'fresh', kind: 'quote', span: 'full', text: 'Fresh' }] };
    s.setServerConfig(config); s.query.error = null;
    assert.ok(s.render().some(n => n.props.href === '/w/test-team/projects/project'));
    await s.flush();
    tree = s.render();
    assert.deepEqual(tree.find(n => n.type === s.Canvas)!.props.config, config);
    assert.equal(tree.find(n => n.type === s.Canvas)!.props.aiContext.initiallyOpen, true);
    await tree.find(n => n.type === 'button' && n.props.children?.includes(' Sub-page'))!.props.onClick();
    assert.deepEqual(s.links, ['/w/test-team/projects/project/pages/created']);
    assert.equal(s.writes.length, 0);
    s.query.error = Object.assign(new Error('access denied'), { status: 403 });
    tree = s.render();
    assert.ok(!tree.some(n => n.type === s.Canvas || n.props.children === 'Retry loading'));
    assert.ok(tree.some(n => n.props.children === 'Page not found in this project.'));
  } finally { s.restore(); }
});

test('an unsupported page cannot fall back to an editable blank document', async () => {
  const s = setup('future-format');
  try {
    s.setServerConfig({ version: 2, blocks: [] } as unknown as PageConfig);
    s.render(); await s.flush();
    const tree = s.render();
    assert.ok(tree.some(n => n.props.role === 'alert'));
    assert.ok(!tree.some(n => n.type === s.Canvas || n.type === s.Header));
    assert.equal(s.writes.length, 0);
  } finally { s.restore(); }
});

test('an empty draft over a nonempty page needs an explicit choice before any autosave', async () => {
  const s = setup('recovery-empty');
  try {
    const config: PageConfig = { version: 1, blocks: [{ id: 'safe', kind: 'quote', span: 'full', text: 'Keep me' }] };
    s.setServerConfig(config);
    s.recovery.write({ config: emptyPageConfig(), title: 'stale title' });
    s.render(); await s.flush();
    const tree = s.render();
    assert.ok(!tree.some(n => n.type === s.Canvas || n.type === s.Header));
    tree.find(n => n.props.children === 'Keep saved page')!.props.onClick();
    assert.equal(s.recovery.read(), null);
    assert.deepEqual(s.render().find(n => n.type === s.Canvas)!.props.config, config);
    assert.equal(s.writes.length, 0);
    s.recovery.write({ config: emptyPageConfig() }); await s.remount();
    s.render().find(n => n.props.children === 'Review empty draft')!.props.onClick();
    assert.deepEqual(s.render().find(n => n.type === s.Canvas)!.props.config, emptyPageConfig());
    assert.equal(s.writes.length, 0);
    s.render().find(n => n.type === s.Status)!.props.onSave(); await s.flush();
    assert.deepEqual(s.writes, [{ config: emptyPageConfig() }]);
  } finally { s.restore(); }
});
