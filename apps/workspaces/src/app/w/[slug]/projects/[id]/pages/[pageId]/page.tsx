'use client';

// A project page: always-live Notion-style canvas (no edit/view toggle) with a
// cover/icon/title header. Block edits autosave (debounced, flushed on
// unmount); header metadata saves immediately via partial PATCH.

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { sessionIdentity } from '@vectra/auth';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { Loader2, Plus, Building2 } from 'lucide-react';
import {
  useProjectPage, useUpdateProjectPage, useProjectPages, useCreateProjectPage, useDeleteProjectPage,
  projectPageQueryKeys,
} from '@/lib/hooks/useProjectPages';
import type { ProjectPage } from '@/lib/api/projects.api';
import { isPageConfig, emptyPageConfig, parseHeaderSettings, type PageConfig } from '@/lib/projectPage/blocks';
import LivePageCanvas from '@/components/projectPage/LivePageCanvas';
import { PageHeader, type PageHeaderUpdate } from '@/components/projectPage/PageHeader';
import { SaveQueue, serializeSaveGroup, waitForSaveGroup, type SaveState } from '@/lib/projectPage/saveQueue';
import { PageTree } from '@/components/projectPage/PageTree';
import { NewClientPageModal } from '@/components/projectPage/NewClientPageModal';
import Breadcrumbs from '@/components/shared/Breadcrumbs';
import { PageDraftRecovery, pageRecoveryKey, type RecoverySnapshot } from '@/lib/projectPage/draftRecovery';
import { PageSaveStatus } from '@/components/projectPage/PageSaveStatus';

export default function ProjectPagePage() {
  const params = useParams<{ slug: string; id: string; pageId: string }>();
  const projectId = params?.id as string;
  const pageId = params?.pageId as string;
  const { user } = useAuth();
  const identity = sessionIdentity(user);
  // A new identity gets a fresh draft and a queue bound to that page only.
  const projectHref = `/w/${encodeURIComponent(params.slug)}/projects/${encodeURIComponent(projectId)}`;
  return <ProjectPageSession key={`${projectHref}:${pageId}:${identity}`} projectId={projectId} pageId={pageId}
    projectHref={projectHref} identity={identity} />;
}

function ProjectPageSession({ projectId, pageId, identity, projectHref }: {
  projectId: string; pageId: string; identity: string; projectHref: string;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const queryClient = useQueryClient();

  const { data: page, isLoading, isPending, isFetching, isPaused, error, refetch } = useProjectPage(pageId);
  const status = error && 'status' in error ? error.status : null;
  const unavailable = status === 401 || status === 403 || status === 404 || (!!page && (page.id !== pageId || page.project_id !== projectId));
  const update = useUpdateProjectPage(pageId, projectId);
  const { data: allPages } = useProjectPages(projectId);
  const createSubPage = useCreateProjectPage(projectId);
  const deletePage = useDeleteProjectPage(projectId);
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const [createError, setCreateError] = useState(false);
  const [newClientPageOpen, setNewClientPageOpen] = useState(false);

  async function addSubPageUnder(parentPageId: string) {
    if (addingUnder) return;
    setAddingUnder(parentPageId);
    setCreateError(false);
    try {
      const created = await createSubPage.mutateAsync({ title: 'Untitled', parent_page_id: parentPageId });
      if (mounted.current) router.push(`${projectHref}/pages/${encodeURIComponent(created.id)}`);
    } catch {
      if (mounted.current) setCreateError(true);
    } finally {
      setAddingUnder(null);
    }
  }

  const [config, setConfig] = useState<PageConfig>(emptyPageConfig());
  const [seeded, setSeeded] = useState(false);
  const [seedFailure, setSeedFailure] = useState<'unavailable' | 'invalid' | null>(null);
  const [retried, setRetried] = useState(false);
  const actions = useRef<HTMLDivElement>(null);
  const [headerDraft, setHeaderDraft] = useState<PageHeaderUpdate>({});
  const [saveState, setSaveState] = useState<SaveState>({ revision: 0, savedRevision: 0, status: 'idle' });
  const saveStateRef = useRef<SaveState>({ revision: 0, savedRevision: 0, status: 'idle' });
  const [recovered, setRecovered] = useState(false);
  const recoveredRef = useRef(false);
  const [emptyDraftConflict, setEmptyDraftConflict] = useState(false);
  const [recoveryWarning, setRecoveryWarning] = useState(false);
  const mounted = useRef(true);
  const pageRef = useRef(page);
  pageRef.current = page;
  type Patch = PageHeaderUpdate & { config?: Record<string, unknown> };
  const saveGroup = pageRecoveryKey(identity, projectId, pageId);
  const [recovery] = useState(() => new PageDraftRecovery<Patch>(saveGroup));
  const recoverySnapshot = useRef<RecoverySnapshot<Patch> | null>(null);
  const [queue] = useState(() => new SaveQueue<Patch>(
    (patch) => update.mutateAsync(patch),
    (older, newer) => ({ ...older, ...newer,
      ...(older.header_settings || newer.header_settings ? {
        header_settings: { ...older.header_settings, ...newer.header_settings },
      } : {}),
    }),
    (state) => {
      saveStateRef.current = state;
      if (state.status === 'saved' && state.revision === state.savedRevision && recoverySnapshot.current) { recovery.acknowledge(recoverySnapshot.current.id); recoverySnapshot.current = null; }
      if (state.status === 'saved') recoveredRef.current = false;
      if (mounted.current) { setSaveState(state); if (state.status === 'saved') setRecovered(false); }
    },
    (work) => serializeSaveGroup(saveGroup, work),
  ));

  useEffect(() => {
    if (!page || unavailable || seeded || isLoading || isPending || isFetching || isPaused || error || !isPageConfig(page.config)) return;
    let cancelled = false;
    // Revisiting a page must not seed from cache before its leaving-session
    // flush updates that cache. Observe the newest response after the drain.
    void waitForSaveGroup(saveGroup).then(() => {
      const current = queryClient.getQueryData<ProjectPage>(projectPageQueryKeys.page(pageId, identity)) ?? pageRef.current;
      if (cancelled) return;
      if (!current || current.id !== pageId || current.project_id !== projectId) {
        setSeedFailure('unavailable');
        return;
      }
      if (!isPageConfig(current.config)) {
        setSeedFailure('invalid');
        return;
      }
      setSeedFailure(null);
      const snapshot = recovery.read();
      recoverySnapshot.current = snapshot;
      const draft = snapshot?.patch;
      const restored = isPageConfig(draft?.config) ? draft.config : null;
      // An old empty draft must never turn a title edit into a page wipe.
      setEmptyDraftConflict(!!restored && !restored.blocks.length && current.config.blocks.length > 0);
      setConfig(restored ?? current.config);
      if (draft) {
        const { config: _config, ...header } = draft;
        if (snapshot && !restored) recoverySnapshot.current = { ...snapshot, patch: header };
        setHeaderDraft(header);
        recoveredRef.current = true;
        setRecovered(true);
      }
      setRecoveryWarning(!recovery.durable);
      setSeeded(true);
    });
    return () => { cancelled = true; };
  }, [page, pageId, projectId, identity, queryClient, seeded, recovery, saveGroup, unavailable, isLoading, isPending, isFetching, isPaused, error]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Best effort for SPA navigation; hard browser exits are not guaranteed.
      void queue.flush();
    };
  }, [queue]);

  useEffect(() => {
    if (saveState.revision <= saveState.savedRevision && !recovered) return;
    const warnBeforeExit = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
      void queue.flush();
    };
    window.addEventListener('beforeunload', warnBeforeExit);
    return () => window.removeEventListener('beforeunload', warnBeforeExit);
  }, [queue, saveState.revision, saveState.savedRevision, recovered]);

  function remember(patch: Patch) {
    const prior = recoverySnapshot.current?.patch ?? {};
    recoverySnapshot.current = recovery.write({ ...prior, ...patch,
      ...(prior.header_settings || patch.header_settings ? { header_settings: { ...prior.header_settings, ...patch.header_settings } } : {}),
    });
    setRecoveryWarning(!recovery.durable);
    return recoverySnapshot.current.patch;
  }
  function saveNow() {
    if (saveStateRef.current.status === 'saving') return;
    if (recoveredRef.current && recoverySnapshot.current && saveStateRef.current.revision === 0) {
      recoveredRef.current = false;
      setRecovered(false);
      queue.enqueue(recoverySnapshot.current.patch, 0);
    }
    void queue.flush();
  }

  function changeConfig(next: PageConfig) {
    setConfig(next);
    queue.enqueue(remember({ config: next as unknown as Record<string, unknown> }));
  }

  function changeHeader(patch: PageHeaderUpdate) {
    const pendingPatch = remember(patch);
    setHeaderDraft((previous) => ({ ...previous, ...patch,
      ...(previous.header_settings || patch.header_settings ? {
        header_settings: { ...previous.header_settings, ...patch.header_settings },
      } : {}),
    }));
    queue.enqueue(pendingPatch, 0);
  }

  const back = <Link href={projectHref} className="inline-flex min-h-[44px] items-center rounded-vx-md px-3 text-vx-label text-vx-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">← Back to project</Link>;
  const action = 'inline-flex min-h-[44px] items-center rounded-vx-md bg-vx-accent px-4 text-vx-label font-semibold text-vx-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent focus-visible:ring-offset-2';
  const denied = unavailable || seedFailure === 'unavailable';
  const loading = !seeded && !denied && !isPaused && (isLoading || isPending || isFetching);
  const opening = !seeded && !denied && !isPaused && !error && !seedFailure && !!page && isPageConfig(page.config);
  const busy = loading || opening;
  useEffect(() => {
    // When a retry becomes terminal its button disappears. Keep keyboard navigation in the page.
    if (retried && denied && typeof document !== 'undefined' && document.activeElement === document.body) {
      actions.current?.querySelector('a')?.focus();
    }
    if (retried && (seeded || denied)) setRetried(false);
  }, [retried, denied, seeded]);

  if (!seeded || denied || !page) {
    const message = denied ? 'Page not found in this project.'
      : loading ? 'Loading page.'
      : opening ? 'Opening page.'
      : isPaused ? 'You are offline. Reconnect to load this page.'
      : error || !page ? 'Could not load this page. Please try again.'
      : 'This version of the page cannot be opened safely. Your saved content is unchanged.';
    return <div className="max-w-3xl mx-auto px-6 py-16 text-vx-ink">
      <p role={busy ? 'status' : 'alert'} className="flex items-center gap-2">
        {busy ? <><Loader2 aria-hidden="true" className="w-5 h-5 animate-spin motion-reduce:animate-none" />{message}</> : message}
      </p>
      <div ref={actions} className="mt-4 flex flex-wrap gap-2">
        {!denied && (!busy || retried) && <button type="button" className={action} aria-disabled={busy} onClick={() => {
          if (busy) return;
          setRetried(true);
          void refetch({ cancelRefetch: false });
        }}>Retry loading</button>}
        {back}
      </div>
    </div>;
  }
  if (emptyDraftConflict) {
    return <div className="max-w-3xl mx-auto px-6 py-16 text-vx-ink">
      <h1 className="text-xl font-semibold">Review recovered changes</h1>
      <p className="my-4">The draft in this tab is empty. Saving it would remove all blocks from the saved page.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={action} onClick={() => {
          if (!isPageConfig(page.config)) return;
          const draft = recoverySnapshot.current;
          if (draft) recovery.acknowledge(draft.id);
          recoverySnapshot.current = null;
          setHeaderDraft({}); setConfig(page.config); recoveredRef.current = false; setRecovered(false); setEmptyDraftConflict(false);
        }}>Keep saved page</button>
        <button type="button" className="min-h-[44px] rounded-vx-md px-3 text-vx-label underline focus-visible:ring-2 focus-visible:ring-vx-accent"
          onClick={() => setEmptyDraftConflict(false)}>Review empty draft</button>
        {back}
      </div>
    </div>;
  }

  const displayPage = { ...page, ...headerDraft,
    header_settings: { ...page.header_settings, ...headerDraft.header_settings },
  };
  const fullWidth = parseHeaderSettings(displayPage.header_settings).full_width;

  return (
    <div className="workspace-project-page min-h-[calc(100vh-64px)] bg-gray-50/50 dark:bg-dark-bg"
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's' && !event.nativeEvent.isComposing) {
          event.preventDefault(); event.stopPropagation();
          // Header and some block editors commit on blur. Include their current
          // DOM draft before flushing, then return to the same editing position.
          const editor = event.target as HTMLElement | undefined;
          if (editor?.isContentEditable || editor?.matches?.('input,textarea,select')) {
            const selection = window.getSelection?.();
            const range = editor.isContentEditable && selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
            editor.blur();
            if (editor.isConnected) {
              editor.focus({ preventScroll: true });
              if (range?.startContainer.isConnected && selection) { selection.removeAllRanges(); selection.addRange(range); }
            }
          }
          saveNow();
        }
      }}>
      <div className={`${fullWidth ? 'max-w-none' : 'max-w-6xl'} mx-auto px-4 lg:px-8 py-8`}>
        <div className="workspace-page-toolbar flex items-center justify-between gap-3 mb-4 flex-wrap">
          <Breadcrumbs nodeType="project_page" id={pageId} />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button onClick={() => setNewClientPageOpen(true)}
              className="inline-flex !min-h-[44px] min-w-[44px] items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border text-gray-900 dark:text-white text-sm font-semibold hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60">
              <Building2 className="w-4 h-4" /> New client page
            </button>
            <button onClick={() => addSubPageUnder(pageId)} disabled={!!addingUnder}
              className="inline-flex !min-h-[44px] min-w-[44px] items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border text-gray-900 dark:text-white text-sm font-semibold hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60">
              {addingUnder === pageId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Sub-page
            </button>
          </div>
        </div>

        {createError && <p role="alert" className="mb-4 text-vx-label text-vx-risk-r-fg">Could not create the sub-page. Check your connection and try again.</p>}
        <PageSaveStatus state={saveState} recovered={recovered} recoveryWarning={recoveryWarning}
          errorMessage={queue.errorMessage} onSave={saveNow} />
        <PageHeader page={displayPage} onUpdate={changeHeader} />

        <div className="workspace-project-content min-w-0">
          <LivePageCanvas config={config} projectId={projectId} pageId={pageId} onChange={changeConfig}
            aiContext={{ title: displayPage.title, editRevision: saveState.revision, getEditRevision: () => saveStateRef.current.revision, initiallyOpen: search?.get('ai') === '1' }} />
        </div>

        {(allPages ?? []).some((p) => p.parent_page_id === pageId) && (
          <div className="mt-8">
            <h2 className="text-sm font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">Sub-pages</h2>
            <PageTree pages={allPages ?? []} projectId={projectId} parentId={pageId}
              onDelete={(id) => deletePage.mutate(id)} onAddSubPage={addSubPageUnder} addingUnder={addingUnder} />
          </div>
        )}
      </div>

      <NewClientPageModal open={newClientPageOpen} onClose={() => setNewClientPageOpen(false)} />
    </div>
  );
}
