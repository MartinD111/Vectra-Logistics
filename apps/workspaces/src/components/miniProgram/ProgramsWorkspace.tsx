'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowRight, Blocks, Loader2, Plus, Sparkles } from 'lucide-react';
import { useT, VxButton, VxCard, VxEmptyState, VxInput } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { usePrograms, useCreateProgram, useUpdateProgram } from '@/lib/hooks/useProjects';
import { useFolderTree } from '@/lib/hooks/useFolders';
import { isMiniProgramConfig, emptyMiniProgram } from '@/lib/miniProgram/blocks';
import { availableStarterId, STARTERS } from '@/lib/miniProgram/templates';
import { MAX_PROGRAM_PROMPT_CHARS } from '@/lib/miniProgram/aiPatch';
import { writeProgramIntentHandoff, type ProgramIntentScope } from '@/lib/miniProgram/programIntentHandoff';
import { BlockIcon } from '@/components/miniProgram/icon';
import { FolderIcon } from '@/components/icons/IconPicker';
import type { FolderTree } from '@/lib/api/folders.api';
import type { Program } from '@/lib/api/projects.api';

type FlatFolder = { id: string; name: string; icon: string | null; depth: number };

function flattenFolders(tree: FolderTree[], depth = 0): FlatFolder[] {
  return tree.flatMap((folder) => [
    { id: folder.id, name: folder.name, icon: folder.icon, depth },
    ...flattenFolders(folder.children, depth + 1),
  ]);
}

function ProgramFolderMenu({ programId, currentFolderId, folders }: {
  programId: string;
  currentFolderId: string | null;
  folders: FlatFolder[];
}) {
  const { t } = useT();
  const update = useUpdateProgram(programId);
  return (
    <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-vx-label text-vx-ink-2">
      <span className="sr-only">{t('programs.launcher.folderLabel')}</span>
      <select
        aria-label={t('programs.launcher.folderLabel')}
        value={currentFolderId ?? ''}
        onChange={(event) => update.mutate({ folder_id: event.target.value || null })}
        onClick={(event) => event.stopPropagation()}
        className="min-h-11 min-w-0 flex-1 rounded-vx-md border border-vx-line bg-vx-surface px-3 text-vx-label text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
      >
        <option value="">{t('programs.launcher.unfiled')}</option>
        {folders.map((folder) => (
          <option key={folder.id} value={folder.id}>{'—'.repeat(folder.depth)} {folder.name}</option>
        ))}
      </select>
    </label>
  );
}

function ProgramCard({ program, workspaceSlug, folders }: {
  program: Program;
  workspaceSlug: string;
  folders: FlatFolder[];
}) {
  const { t } = useT();
  const meta = (program.config as { meta?: { icon?: string; subtitle?: string } }).meta ?? {};
  const editorHref = `/w/${encodeURIComponent(workspaceSlug)}/programs/${encodeURIComponent(program.id)}`;
  const runHref = `${editorHref}/run`;
  const currentFolder = folders.find((folder) => folder.id === program.folder_id);

  return (
    <VxCard padding="md" className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-vx-md bg-vx-accent-soft text-vx-accent">
          <BlockIcon name={meta.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-vx-body font-semibold text-vx-ink">{program.name}</h2>
          {meta.subtitle && <p className="mt-1 truncate text-vx-label text-vx-ink-2">{meta.subtitle}</p>}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Link href={runHref} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
          {t('programs.launcher.openSavedVersion')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link href={editorHref} className="inline-flex min-h-11 items-center justify-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
          {t('programs.launcher.edit')}
        </Link>
      </div>
      {folders.length > 0 && (
        <div className="flex min-w-0 items-center gap-2 border-t border-vx-line pt-3">
          <FolderIcon name={currentFolder?.icon ?? null} className="h-4 w-4 shrink-0 text-vx-ink-3" />
          <ProgramFolderMenu programId={program.id} currentFolderId={program.folder_id} folders={folders} />
        </div>
      )}
    </VxCard>
  );
}

export default function ProgramsWorkspace() {
  const { t } = useT();
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const workspaceSlug = params?.slug ?? '';
  const { data: programs, isLoading, isError, refetch } = usePrograms();
  const { data: folderTree } = useFolderTree();
  const createProgram = useCreateProgram();
  const createLock = useRef(false);
  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<'intent' | 'starter'>('intent');
  const [programName, setProgramName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [templateId, setTemplateId] = useState('blank');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [createError, setCreateError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<{ scope: ProgramIntentScope; programId: string; prompt: string } | null>(null);
  const [handoffError, setHandoffError] = useState(false);

  useEffect(() => {
    const requestedStarter = availableStarterId(new URLSearchParams(window.location.search).get('template'));
    if (!requestedStarter) return;
    setTemplateId(requestedStarter);
    setMode('starter');
    setFormOpen(true);
  }, []);

  const flatFolders = useMemo(() => flattenFolders(folderTree ?? []), [folderTree]);
  const miniPrograms = (programs ?? [])
    .filter((program) => isMiniProgramConfig(program.config))
    .filter((program) => folderFilter === 'all' || (folderFilter === 'unfiled'
      ? !program.folder_id
      : program.folder_id === folderFilter));

  function scopedHref(programId: string) {
    return `/w/${encodeURIComponent(workspaceSlug)}/programs/${encodeURIComponent(programId)}`;
  }

  async function openRecoveredProgram(withPrompt: boolean) {
    if (!recovery) return;
    if (withPrompt && !writeProgramIntentHandoff(recovery.scope, recovery.prompt)) {
      setHandoffError(true);
      return;
    }
    router.push(scopedHref(recovery.programId));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createLock.current || createProgram.isPending || recovery) return;
    createLock.current = true;
    setCreateError(null);
    setHandoffError(false);
    setRecovery(null);
    if (!workspaceSlug || !user?.id || !user.company_id) {
      setCreateError(t('programs.launcher.sessionUnavailable'));
      createLock.current = false;
      return;
    }
    const name = programName.trim() || t('programs.launcher.defaultProgramName');
    const request = mode === 'intent' ? prompt.trim() : '';
    const starter = STARTERS.find((item) => item.id === templateId && !item.comingSoon) ?? STARTERS[0];
    const config = request ? emptyMiniProgram(name) : starter.build();
    config.meta.title = name;
    try {
      const created = await createProgram.mutateAsync({
        name,
        config: config as unknown as Record<string, unknown>,
      });
      if (request) {
        const scope: ProgramIntentScope = {
          userId: user.id,
          companyId: user.company_id,
          workspaceSlug,
          programId: created.id,
        };
        if (!writeProgramIntentHandoff(scope, request)) {
          setRecovery({ scope, programId: created.id, prompt: request });
          setHandoffError(true);
          return;
        }
      }
      router.push(scopedHref(created.id));
    } catch {
      setCreateError(t('programs.launcher.createError'));
    } finally {
      createLock.current = false;
    }
  }

  return (
    <main className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-8 text-vx-ink sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="mb-2 inline-flex items-center gap-2 text-vx-label font-semibold uppercase tracking-wide text-vx-accent">
              <Blocks className="h-4 w-4" aria-hidden="true" />{t('programs.launcher.eyebrow')}
            </p>
            <h1 className="text-vx-display font-semibold text-vx-ink">{t('programs.launcher.title')}</h1>
            <p className="mt-3 max-w-xl text-vx-body text-vx-ink-2">{t('programs.launcher.intro')}</p>
            <Link href={`/w/${encodeURIComponent(workspaceSlug)}/pipeline`} className="mt-3 inline-flex min-h-11 items-center gap-2 text-vx-label font-semibold text-vx-accent underline">
              <Sparkles className="h-4 w-4" aria-hidden="true" />Z AI sestavi avtomatiziran proces in poglede
            </Link>
          </div>
          <VxButton variant="secondary" size="lg" leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            aria-expanded={formOpen} aria-controls="program-create-form" onClick={() => setFormOpen((open) => !open)}>
            {formOpen ? t('programs.launcher.closeCreateForm') : t('programs.launcher.newProgram')}
          </VxButton>
        </header>

        {formOpen && (
          <VxCard id="program-create-form" padding="lg" className="space-y-6">
            <div>
              <div className="flex items-center gap-2 text-vx-accent">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
                <h2 className="text-vx-heading font-semibold text-vx-ink">{t('programs.launcher.createHeading')}</h2>
              </div>
              <p className="mt-2 text-vx-body text-vx-ink-2">{t('programs.launcher.createIntro')}</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('programs.launcher.startModeLabel')}>
              <VxButton variant="secondary" className={mode === 'intent' ? 'bg-vx-accent-soft text-vx-accent' : ''} aria-pressed={mode === 'intent'} onClick={() => setMode('intent')}>
                {t('programs.launcher.describeTab')}
              </VxButton>
              <VxButton variant="secondary" className={mode === 'starter' ? 'bg-vx-accent-soft text-vx-accent' : ''} aria-pressed={mode === 'starter'} onClick={() => setMode('starter')}>
                {t('programs.launcher.templateTab')}
              </VxButton>
            </div>
            <form onSubmit={submit} className="space-y-6">
              <VxInput label={t('programs.launcher.programNameLabel')} value={programName}
                onChange={(event) => setProgramName(event.target.value)} placeholder={t('programs.launcher.programNamePlaceholder')}
                maxLength={120} />
              {mode === 'intent' ? (
                <label className="block text-vx-body font-semibold text-vx-ink">
                  {t('programs.launcher.requestLabel')}
                  <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={MAX_PROGRAM_PROMPT_CHARS} rows={5}
                    aria-describedby="program-request-hint"
                    className="mt-2 min-h-32 w-full resize-y rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 py-3 text-vx-body font-normal text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
                    placeholder={t('programs.launcher.requestPlaceholder')} />
                  <span id="program-request-hint" className="mt-2 block text-vx-label font-normal text-vx-ink-2">{t('programs.launcher.requestHint')}</span>
                </label>
              ) : (
                <fieldset className="min-w-0">
                  <legend className="text-vx-body font-semibold text-vx-ink">{t('programs.launcher.startFrom')}</legend>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {STARTERS.map((starter) => (
                      <button key={starter.id} type="button" disabled={starter.comingSoon}
                        aria-pressed={templateId === starter.id}
                        onClick={() => !starter.comingSoon && setTemplateId(starter.id)}
                        className={`flex min-h-24 min-w-0 items-start gap-3 rounded-vx-md border p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent ${starter.comingSoon ? 'cursor-not-allowed opacity-50' : templateId === starter.id ? 'border-vx-accent bg-vx-accent-soft' : 'border-vx-line hover:bg-vx-surface-2'}`}>
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-vx-md bg-vx-surface-2 text-vx-accent">
                          <BlockIcon name={starter.icon} className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2 text-vx-body font-semibold text-vx-ink">
                            <span className="truncate">{starter.name}</span>
                            {starter.comingSoon && <span className="shrink-0 rounded-vx-full border border-vx-line px-2 py-1 text-vx-label text-vx-ink-2">{t('programs.launcher.comingSoon')}</span>}
                          </span>
                          <span className="mt-1 block text-vx-label font-normal text-vx-ink-2">{starter.description}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              {createError && <p role="alert" className="text-vx-body text-vx-danger">{createError}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <VxButton type="submit" variant="primary" size="lg" loading={createProgram.isPending}
                  disabled={createProgram.isPending || !!recovery || (mode === 'intent' && !prompt.trim())}
                  leftIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}>
                  {t('programs.launcher.createAndOpen')}
                </VxButton>
                <VxButton variant="ghost" onClick={() => setFormOpen(false)}>{t('programs.launcher.closeCreateForm')}</VxButton>
              </div>
            </form>
          </VxCard>
        )}

        {recovery && (
          <div role="alert" className="rounded-vx-md border border-vx-danger bg-vx-surface p-4 text-vx-body text-vx-ink">
            <p className="font-semibold">{t('programs.launcher.handoffFailureTitle')}</p>
            <p className="mt-1 text-vx-ink-2">{t('programs.launcher.handoffFailureBody')}</p>
            {handoffError && <p className="mt-2 text-vx-label text-vx-danger">{t('programs.launcher.handoffRetryError')}</p>}
            <p className="mt-3 rounded-vx-md bg-vx-surface p-3 text-vx-label">{recovery.prompt}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <VxButton variant="primary" onClick={() => void openRecoveredProgram(true)}>{t('programs.launcher.retryWithRequest')}</VxButton>
              <VxButton variant="secondary" onClick={() => void openRecoveredProgram(false)}>{t('programs.launcher.openCreatedProgram')}</VxButton>
            </div>
          </div>
        )}

        <section aria-labelledby="program-list-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="program-list-heading" className="text-vx-heading font-semibold text-vx-ink">{t('programs.launcher.yourPrograms')}</h2>
              <p className="mt-1 text-vx-label text-vx-ink-2">{t('programs.launcher.programsDescription')}</p>
            </div>
            {flatFolders.length > 0 && (
              <label className="flex min-h-11 items-center gap-2 text-vx-label text-vx-ink-2">
                <span>{t('programs.launcher.filterByFolder')}</span>
                <select value={folderFilter} onChange={(event) => setFolderFilter(event.target.value)}
                  className="min-h-11 max-w-64 rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
                  <option value="all">{t('programs.launcher.allFolders')}</option>
                  <option value="unfiled">{t('programs.launcher.unfiled')}</option>
                  {flatFolders.map((folder) => <option key={folder.id} value={folder.id}>{'—'.repeat(folder.depth)} {folder.name}</option>)}
                </select>
              </label>
            )}
          </div>
          {isError && <VxEmptyState variant="error" onRetry={() => void refetch()} />}
          {isLoading ? (
            <div role="status" className="flex min-h-40 items-center justify-center gap-3 text-vx-body text-vx-ink-2">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />{t('programs.launcher.loadingPrograms')}
            </div>
          ) : miniPrograms.length === 0 ? (
            <VxEmptyState variant="empty" icon={<Blocks className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
              title={folderFilter === 'all' ? t('programs.launcher.emptyTitle') : t('programs.launcher.filteredEmptyTitle')}
              body={folderFilter === 'all' ? t('programs.launcher.emptyBody') : t('programs.launcher.filteredEmptyBody')} />
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {miniPrograms.map((program) => <ProgramCard key={program.id} program={program} workspaceSlug={workspaceSlug} folders={flatFolders} />)}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
