import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { translate, translatePlural } from '../../../../../packages/ui/src/i18n/translate';
import { readProgramIntentHandoff, type ProgramIntentScope, type ProgramIntentStorage } from '../../lib/miniProgram/programIntentHandoff';

type Element = { type: unknown; props: Record<string, any> };
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  return [node, ...elements(node.props.children)];
}

function setup(options: {
  projectId?: string;
  projects?: { id: string; name: string }[];
  programs?: Record<string, unknown>[];
  isLoading?: boolean;
  isError?: boolean;
  isPending?: boolean;
  create?: (data: Record<string, unknown>) => Promise<{ id: string }>;
  sessionStorage?: ProgramIntentStorage;
} = {}) {
  const hooks = React as unknown as Record<string, any>;
  const originalHooks = { useState: hooks.useState, useRef: hooks.useRef, useEffect: hooks.useEffect, useMemo: hooks.useMemo };
  const slots: any[] = [];
  let cursor = 0;
  hooks.useState = (initial: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [slots[index], (next: unknown) => { slots[index] = typeof next === 'function' ? (next as (previous: unknown) => unknown)(slots[index]) : next; }];
  };
  hooks.useRef = (initial: unknown) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = { current: initial };
    return slots[index];
  };
  const cleanups: (() => void)[] = [];
  hooks.useEffect = (effect: () => void | (() => void)) => {
    const index = cursor++;
    if (index in slots) return;
    slots[index] = true;
    const cleanup = effect();
    if (cleanup) cleanups.push(cleanup);
  };
  hooks.useMemo = (factory: () => unknown) => { cursor++; return factory(); };

  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const originalLoad = loader._load;
  let pushed: string[] = [];
  let createCalls = 0;
  let lastCreate: Record<string, unknown> | null = null;
  let refetchCalls = 0;
  const createProgram = async (data: Record<string, unknown>) => {
    createCalls++;
    lastCreate = data;
    return options.create ? options.create(data) : { id: 'program-9' };
  };
  const t = (key: string, vars?: Record<string, string | number>) => translate(key as never, vars);
  const ui = {
    useT: () => ({ t, tn: (key: string, count: number, vars?: Record<string, string | number>) => translatePlural(key as never, count, vars) }),
    VxButton: ({ children, ...props }: Record<string, any>) => React.createElement('button', props, children),
    VxCard: ({ children, ...props }: Record<string, any>) => React.createElement('div', props, children),
    VxInput: (props: Record<string, any>) => React.createElement('input', props),
    VxEmptyState: (props: Record<string, any>) => React.createElement('div', { role: props.variant === 'error' ? 'alert' : undefined, ...props }, props.title, props.body),
  };
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return ui;
    if (name === '@/context/AuthContext') return { useAuth: () => ({ user: { id: 'user-1', company_id: 'company-1' } }) };
    if (name === '@/lib/hooks/useProjects') return {
      useProjects: () => ({ data: options.projects ?? [] }),
      usePrograms: () => ({ data: options.programs ?? [], isLoading: !!options.isLoading, isError: !!options.isError, refetch: async () => { refetchCalls++; } }),
      useCreateProgram: () => ({ isPending: !!options.isPending, mutateAsync: createProgram }),
      useUpdateProgram: () => ({ mutate: () => undefined }),
    };
    if (name === '@/lib/hooks/useFolders') return { useFolderTree: () => ({ data: [] }) };
    if (name === '@/lib/miniProgram/blocks') return require('../../lib/miniProgram/blocks');
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    if (name === '@/lib/miniProgram/templates') return require('../../lib/miniProgram/templates');
    if (name === '@/lib/miniProgram/programIntentHandoff') return require('../../lib/miniProgram/programIntentHandoff');
    if (name === 'next/navigation') return { useParams: () => ({ slug: 'dispatch' }), useRouter: () => ({ push: (url: string) => { pushed.push(url); } }) };
    if (name === 'next/link') return { __esModule: true, default: ({ children, ...props }: Record<string, any>) => React.createElement('a', props, children) };
    if (name === '@/components/miniProgram/icon') return { BlockIcon: () => null };
    if (name === '@/components/icons/IconPicker') return { FolderIcon: () => null };
    return originalLoad(name, parent, main);
  };

  const browser = { sessionStorage: options.sessionStorage ?? new MapStorage(), location: { search: '' } };
  (globalThis as unknown as { window: unknown }).window = browser;
  delete require.cache[require.resolve('./ProgramsWorkspace')];
  delete require.cache[require.resolve('./ProgramLauncher')];
  const Workspace = require('./ProgramsWorkspace').default as () => unknown;
  const { ProgramLauncher } = require('./ProgramLauncher');
  const render = () => {
    cursor = 0;
    const tree = options.projectId ? [] : elements(Workspace());
    const launcher = tree.find(node => node.type === ProgramLauncher);
    if (!options.projectId && !launcher) return tree;
    const form = ProgramLauncher(options.projectId ? { projectId: options.projectId } : launcher!.props);
    return [...tree, ...elements(form.type(form.props))];
  };
  const unmount = () => cleanups.splice(0).forEach(dispose => dispose());
  const click = (label: string) => {
    const node = render().find((element) => (element.type === 'button' || typeof element.type === 'function') && element.props.children === label);
    assert.ok(node, `Missing button: ${label}`);
    node.props.onClick?.({ currentTarget: { isConnected: true, focus() {} } });
  };
  return {
    render,
    click,
    unmount,
    get pushed() { return pushed; },
    get createCalls() { return createCalls; },
    get lastCreate() { return lastCreate; },
    get refetchCalls() { return refetchCalls; },
    cleanup() {
      unmount();
      loader._load = originalLoad;
      delete require.cache[require.resolve('./ProgramsWorkspace')];
      delete require.cache[require.resolve('./ProgramLauncher')];
      Object.assign(hooks, originalHooks);
      delete (globalThis as unknown as { window?: unknown }).window;
    },
  };
}

class MapStorage implements ProgramIntentStorage {
  readonly values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

const scope: ProgramIntentScope = { userId: 'user-1', companyId: 'company-1', workspaceSlug: 'dispatch', programId: 'program-9' };

function openCreateForm(s: ReturnType<typeof setup>) {
  s.click(translate('programs.launcher.newProgram'));
  return s.render();
}

test('launcher preserves loading, empty, and existing-program states with folder filtering', () => {
  const loading = setup({ isLoading: true });
  try { assert.ok(loading.render().some((node) => node.props.role === 'status')); } finally { loading.cleanup(); }

  const empty = setup();
  try { assert.ok(empty.render().some((node) => node.props.title === translate('programs.launcher.emptyTitle'))); } finally { empty.cleanup(); }

  const listed = setup({ programs: [{ id: 'existing', name: 'Existing', folder_id: null, config: { version: 2, meta: { title: 'Existing' }, blocks: [] } }] });
  try { assert.ok(listed.render().some((node) => node.props.program?.id === 'existing')); } finally { listed.cleanup(); }
});

test('request creates a neutral persisted config, writes handoff after success, and routes inside workspace', async () => {
  const storage = new MapStorage();
  const s = setup({ sessionStorage: storage });
  try {
    openCreateForm(s);
    let tree = s.render();
    tree.find((node) => node.type === 'textarea')!.props.onChange({ target: { value: 'Build a shipment CSV checker' } });
    tree = s.render();
    await tree.find((node) => node.type === 'form')!.props.onSubmit({ preventDefault() {} });

    assert.equal(s.createCalls, 1);
    assert.equal('project_id' in s.lastCreate!, false);
    const config = s.lastCreate?.config as { version: number; meta: { title: string }; blocks: unknown[] };
    assert.equal(config.version, 2);
    assert.deepEqual(config.blocks, []);
    assert.equal(config.meta.title, 'Untitled program');
    assert.equal(s.pushed[0], '/w/dispatch/programs/program-9');
    assert.equal(readProgramIntentHandoff(scope, storage)?.prompt, 'Build a shipment CSV checker');
  } finally { s.cleanup(); }
});

test('project launch persists project membership and puts only the brief in the scoped editor handoff', async () => {
  const storage = new MapStorage();
  const s = setup({ projectId: 'project-7', sessionStorage: storage });
  try {
    const tree = openCreateForm(s);
    tree.find(node => node.type === 'textarea')!.props.onChange({ target: { value: '  Match two workbooks by VIN  ' } });
    const submit = s.render().find(node => node.type === 'form')!.props.onSubmit;
    await Promise.all([submit({ preventDefault() {} }), submit({ preventDefault() {} })]);
    assert.equal(s.createCalls, 1);
    assert.equal(s.lastCreate?.project_id, 'project-7');
    assert.doesNotMatch(JSON.stringify(s.lastCreate), /VIN/);
    assert.deepEqual(s.pushed, ['/w/dispatch/programs/program-9']);
    assert.equal(readProgramIntentHandoff(scope, storage)?.prompt, 'Match two workbooks by VIN');
  } finally { s.cleanup(); }
});

test('a late response after leaving a project never redirects or stores its brief', async () => {
  const storage = new MapStorage();
  const s = setup({ projectId: 'project-7', sessionStorage: storage });
  try {
    openCreateForm(s).find(node => node.type === 'textarea')!.props.onChange({ target: { value: 'Review manifests' } });
    const pending = s.render().find(node => node.type === 'form')!.props.onSubmit({ preventDefault() {} });
    s.unmount();
    await pending;
    assert.equal(s.createCalls, 1);
    assert.deepEqual(s.pushed, []);
    assert.equal(storage.values.size, 0);
  } finally { s.cleanup(); }
});

test('failed create leaves the request in the launcher and writes no handoff', async () => {
  const storage = new MapStorage();
  const s = setup({ sessionStorage: storage, create: async () => { throw new Error('server failure'); } });
  try {
    openCreateForm(s);
    let tree = s.render();
    tree.find((node) => node.type === 'textarea')!.props.onChange({ target: { value: 'Do not lose this request' } });
    tree = s.render();
    await tree.find((node) => node.type === 'form')!.props.onSubmit({ preventDefault() {} });
    tree = s.render();
    assert.equal(storage.values.size, 0);
    assert.equal(tree.find((node) => node.type === 'textarea')?.props.value, 'Do not lose this request');
    assert.ok(tree.some((node) => node.props.role === 'alert'));
    assert.deepEqual(s.pushed, []);
  } finally { s.cleanup(); }
});

test('pending create is disabled and starter creation remains an explicit direct path', async () => {
  const pending = setup({ isPending: true });
  try {
    openCreateForm(pending);
    const create = pending.render().find((node) => node.props.children === translate('programs.launcher.createAndOpen'))!;
    assert.equal(create.props.disabled, true);
  } finally { pending.cleanup(); }

  const storage = new MapStorage();
  const starter = setup({ sessionStorage: storage });
  try {
    openCreateForm(starter);
    starter.click(translate('programs.launcher.templateTab'));
    const blank = starter.render().find((node) => node.type === 'button' && String(node.props.className).includes('min-h-24'));
    assert.ok(blank, 'blank starter is selectable');
    blank.props.onClick();
    const form = starter.render().find((node) => node.type === 'form')!;
    await form.props.onSubmit({ preventDefault() {} });
    assert.equal(starter.createCalls, 1);
    assert.deepEqual(starter.pushed, ['/w/dispatch/programs/program-9']);
    assert.equal(storage.values.size, 0);
  } finally { starter.cleanup(); }
});

test('blocked session storage retains request and opens the same created program without a duplicate create', async () => {
  const denied: ProgramIntentStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  const s = setup({ sessionStorage: denied });
  try {
    openCreateForm(s);
    let tree = s.render();
    tree.find((node) => node.type === 'textarea')!.props.onChange({ target: { value: 'Keep this request visible' } });
    tree = s.render();
    await tree.find((node) => node.type === 'form')!.props.onSubmit({ preventDefault() {} });
    tree = s.render();
    assert.equal(s.createCalls, 1);
    assert.ok(tree.some((node) => node.props.children === 'Keep this request visible'));
    assert.ok(tree.some((node) => node.props.children === translate('programs.launcher.retryWithRequest')));
    const openButton = tree.find((node) => node.props.children === translate('programs.launcher.openCreatedProgram'))!;
    openButton.props.onClick();
    await Promise.resolve();
    assert.equal(s.createCalls, 1);
    assert.deepEqual(s.pushed, ['/w/dispatch/programs/program-9']);
  } finally { s.cleanup(); }
});

test('optional project selector links newly created workspace programs to a chosen project', async () => {
  const s = setup({ projects: [{ id: 'proj-42', name: 'Pilot 110A UAT' }] });
  try {
    openCreateForm(s);
    let tree = s.render();
    const projectSelect = tree.find((node) => node.type === 'select' && node.props['aria-label'] === translate('programs.launcher.projectLabel'));
    assert.ok(projectSelect, 'optional project selector should be visible when projects exist');
    projectSelect.props.onChange({ target: { value: 'proj-42' } });
    tree = s.render();
    tree.find((node) => node.type === 'textarea')!.props.onChange({ target: { value: 'Summarize monthly orders' } });
    tree = s.render();
    await tree.find((node) => node.type === 'form')!.props.onSubmit({ preventDefault() {} });
    assert.equal(s.createCalls, 1);
    assert.equal(s.lastCreate?.project_id, 'proj-42');
  } finally { s.cleanup(); }
});
