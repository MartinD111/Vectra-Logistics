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
  const Canvas = () => null, Header = () => null;
  let page = { id: pageId, project_id: 'project', title: 'Saved title', config: emptyPageConfig(), header_settings: {} };
  const qc = { getQueryData: () => page };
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
    if (name === 'next/navigation') return { useParams: () => ({ id: 'project', pageId }), useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams('ai=1') };
    if (name === '@tanstack/react-query') return { useQueryClient: () => qc };
    if (name === '@vectra/auth') return { sessionIdentity: () => 'test-user:tenant' };
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'test-user', company_id: 'tenant' } }) };
    if (name === '@/lib/hooks/useProjectPages') return {
      useProjectPage: () => ({ data: page, isLoading: false }), useUpdateProjectPage: () => update, useProjectPages: () => ({ data: [] }),
      useCreateProjectPage: () => ({ mutateAsync: async () => ({ id: 'created' }) }), useDeleteProjectPage: () => ({}), projectPageQueryKeys: { page: () => [] },
    };
    if (name === '@/lib/projectPage/blocks') return require('./blocks');
    if (name === '@/lib/projectPage/saveQueue') return require('./saveQueue');
    if (name === '@/lib/projectPage/draftRecovery') return require('./draftRecovery');
    if (name === '@/components/projectPage/LivePageCanvas') return { __esModule: true, default: Canvas };
    if (name === '@/components/projectPage/PageHeader') return { PageHeader: Header };
    if (name.startsWith('@/components/')) return { __esModule: true, default: () => null, PageTree: () => null, NewClientPageModal: () => null };
    return savedLoad(name, parent, main);
  };
  delete require.cache[require.resolve('../../app/w/[slug]/projects/[id]/pages/[pageId]/page')];
  const route = require('../../app/w/[slug]/projects/[id]/pages/[pageId]/page').default;
  let child = route();
  const render = () => { cursor = 0; return nodes(child.type(child.props)); };
  const cleanup = () => effects.forEach(effect => effect?.cleanup?.());
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); };
  return { render, Canvas, Header, writes, flush, failing(value: boolean) { failing = value; }, mismatch() { page = { ...page, project_id: 'other-project' }; },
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
    s.render().find(n => n.props.children === 'Save now')!.props.onClick(); await s.flush();
    assert.deepEqual(s.recovery.read()?.patch.config, config);
    await s.remount();
    assert.deepEqual(s.render().find(n => n.type === s.Canvas)!.props.config, config);
    assert.equal(s.render().find(n => n.type === s.Canvas)!.props.aiContext.initiallyOpen, true);
    assert.ok(s.render().some(n => String(n.props.children).startsWith('Recovered unsaved')));
    s.failing(false);
    s.render().find(n => n.type === s.Header)!.props.onUpdate({ title: 'Recovered then renamed' });
    s.render().find(n => n.props.children === 'Save now')!.props.onClick(); await s.flush();
    assert.deepEqual(s.writes.at(-1).config, config);
    assert.equal(s.writes.at(-1).title, 'Recovered then renamed');
    assert.equal(s.recovery.read(), null);
    await s.remount();
    assert.deepEqual(s.render().find(n => n.type === s.Canvas)!.props.config, config);
    assert.equal(s.render().find(n => n.type === s.Header)!.props.page.title, 'Recovered then renamed');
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
