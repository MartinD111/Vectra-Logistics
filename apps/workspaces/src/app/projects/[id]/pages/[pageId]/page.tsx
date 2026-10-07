'use client';

// A project page: always-live Notion-style canvas (no edit/view toggle) with a
// cover/icon/title header. Block edits autosave (debounced, flushed on
// unmount); header metadata saves immediately via partial PATCH.

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { sessionIdentity } from '@vectra/auth';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { Loader2, CheckCircle2, Plus, Building2 } from 'lucide-react';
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

export default function ProjectPagePage() {
  const params = useParams<{ id: string; pageId: string }>();
  const projectId = params?.id as string;
  const pageId = params?.pageId as string;
  const { user } = useAuth();
  const identity = sessionIdentity(user);
  // A new identity gets a fresh draft and a queue bound to that page only.
  return <ProjectPageSession key={`${projectId}:${pageId}:${identity}`} projectId={projectId} pageId={pageId} identity={identity} />;
}

function ProjectPageSession({ projectId, pageId, identity }: { projectId: string; pageId: string; identity: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: page, isLoading } = useProjectPage(pageId);
  const update = useUpdateProjectPage(pageId, projectId);
  const { data: allPages } = useProjectPages(projectId);
  const createSubPage = useCreateProjectPage(projectId);
  const deletePage = useDeleteProjectPage(projectId);
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const [newClientPageOpen, setNewClientPageOpen] = useState(false);

  async function addSubPageUnder(parentPageId: string) {
    setAddingUnder(parentPageId);
    try {
      const created = await createSubPage.mutateAsync({ title: 'Untitled', parent_page_id: parentPageId });
      router.push(`/projects/${projectId}/pages/${created.id}`);
    } finally {
      setAddingUnder(null);
    }
  }

  const [config, setConfig] = useState<PageConfig>(emptyPageConfig());
  const [seeded, setSeeded] = useState(false);
  const [headerDraft, setHeaderDraft] = useState<PageHeaderUpdate>({});
  const [saveState, setSaveState] = useState<SaveState>({ revision: 0, savedRevision: 0, status: 'idle' });
  const mounted = useRef(true);
  const pageRef = useRef(page);
  pageRef.current = page;
  type Patch = PageHeaderUpdate & { config?: Record<string, unknown> };
  const [queue] = useState(() => new SaveQueue<Patch>(
    (patch) => update.mutateAsync(patch),
    (older, newer) => ({ ...older, ...newer,
      ...(older.header_settings || newer.header_settings ? {
        header_settings: { ...older.header_settings, ...newer.header_settings },
      } : {}),
    }),
    (state) => { if (mounted.current) setSaveState(state); },
    (work) => serializeSaveGroup(pageId, work),
  ));

  useEffect(() => {
    if (!page || seeded) return;
    let cancelled = false;
    // Revisiting a page must not seed from cache before its leaving-session
    // flush updates that cache. Observe the newest response after the drain.
    void waitForSaveGroup(pageId).then(() => {
      const current = queryClient.getQueryData<ProjectPage>(projectPageQueryKeys.page(pageId, identity)) ?? pageRef.current;
      if (cancelled || !current) return;
      setConfig(isPageConfig(current.config) ? current.config : emptyPageConfig());
      setSeeded(true);
    });
    return () => { cancelled = true; };
  }, [page, pageId, identity, queryClient, seeded]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Best effort for SPA navigation; hard browser exits are not guaranteed.
      void queue.flush();
    };
  }, [queue]);

  useEffect(() => {
    if (saveState.revision <= saveState.savedRevision) return;
    const warnBeforeExit = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
      void queue.flush();
    };
    window.addEventListener('beforeunload', warnBeforeExit);
    return () => window.removeEventListener('beforeunload', warnBeforeExit);
  }, [queue, saveState.revision, saveState.savedRevision]);

  function changeConfig(next: PageConfig) {
    setConfig(next);
    queue.enqueue({ config: next as unknown as Record<string, unknown> });
  }

  function changeHeader(patch: PageHeaderUpdate) {
    setHeaderDraft((previous) => ({ ...previous, ...patch,
      ...(previous.header_settings || patch.header_settings ? {
        header_settings: { ...previous.header_settings, ...patch.header_settings },
      } : {}),
    }));
    queue.enqueue(patch, 0);
  }

  if (isLoading || (page && !seeded)) {
    return <div className="flex items-center gap-2 text-gray-400 py-20 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Loading page…</div>;
  }
  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16">
        <p className="text-gray-500">Page not found.</p>
        <Link href={`/projects/${projectId}`} className="text-primary-600 text-sm underline mt-2 inline-block">← Back to project</Link>
      </div>
    );
  }

  const displayPage = { ...page, ...headerDraft,
    header_settings: { ...page.header_settings, ...headerDraft.header_settings },
  };
  const fullWidth = parseHeaderSettings(displayPage.header_settings).full_width;

  return (
    <div className="workspace-project-page min-h-[calc(100vh-64px)] bg-gray-50/50 dark:bg-dark-bg">
      <div className={`${fullWidth ? 'max-w-none' : 'max-w-6xl'} mx-auto px-4 lg:px-8 py-8`}>
        <div className="workspace-page-toolbar flex items-center justify-between gap-3 mb-4 flex-wrap">
          <Breadcrumbs nodeType="project_page" id={pageId} />
          <div className="flex items-center gap-2">
            <span role="status" aria-live="polite" className="text-sm inline-flex items-center gap-1">
              {saveState.status === 'saved' && <><CheckCircle2 className="w-4 h-4 text-primary-600" /> Saved</>}
              {saveState.status === 'saving' && <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</>}
              {saveState.status === 'pending' && 'Unsaved changes'}
              {saveState.status === 'error' && <span className="text-red-600">Unsaved changes</span>}
            </span>
            <button onClick={() => setNewClientPageOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border text-gray-900 dark:text-white text-sm font-semibold hover:bg-gray-50 disabled:opacity-60">
              <Building2 className="w-4 h-4" /> New client page
            </button>
            <button onClick={() => addSubPageUnder(pageId)} disabled={addingUnder === pageId}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border text-gray-900 dark:text-white text-sm font-semibold hover:bg-gray-50 disabled:opacity-60">
              {addingUnder === pageId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Sub-page
            </button>
          </div>
        </div>

        {saveState.status === 'error' && <div role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400"><p>Changes could not be saved. Your draft is still here. Retry saving.</p><button type="button" className="mt-2 min-h-[44px] min-w-[44px] rounded px-3 font-semibold text-primary-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400" onClick={() => void queue.flush()}>Retry save</button></div>}
        <PageHeader page={displayPage} onUpdate={changeHeader} />

        <div className="workspace-project-content min-w-0">
          <LivePageCanvas config={config} projectId={projectId} pageId={pageId} onChange={changeConfig} />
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
