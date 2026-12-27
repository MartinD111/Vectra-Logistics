'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowRight, Plus, Sparkles } from 'lucide-react';
import { useT, VxButton, VxCard, VxInput } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useCreateProgram, useProjects } from '@/lib/hooks/useProjects';
import { emptyMiniProgram } from '@/lib/miniProgram/blocks';
import { availableStarterId, STARTERS } from '@/lib/miniProgram/templates';
import { MAX_PROGRAM_PROMPT_CHARS } from '@/lib/miniProgram/aiPatch';
import { writeProgramIntentHandoff, type ProgramIntentScope } from '@/lib/miniProgram/programIntentHandoff';
import { BlockIcon } from '@/components/miniProgram/icon';

export function ProgramLauncher({ projectId }: { projectId?: string }) {
  const { user } = useAuth();
  const { slug } = useParams<{ slug: string }>();
  // An unsubmitted brief and any failed handoff belong to exactly this session and project.
  return <ScopedLauncher key={[user?.company_id, user?.id, slug, projectId].join(':')}
    workspaceSlug={slug} projectId={projectId} userId={user?.id} companyId={user?.company_id} />;
}

function ScopedLauncher({ workspaceSlug, projectId, userId, companyId }: {
  workspaceSlug: string;
  projectId?: string;
  userId?: string;
  companyId?: string | null;
}) {
  const { t } = useT();
  const router = useRouter();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const createProgram = useCreateProgram();
  const { data: projects } = useProjects();
  const createLock = useRef(false);
  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<'intent' | 'starter'>('intent');
  const [programName, setProgramName] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [templateId, setTemplateId] = useState('blank');
  const [createError, setCreateError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<{ scope: ProgramIntentScope; programId: string; prompt: string } | null>(null);
  const [handoffError, setHandoffError] = useState(false);

  useEffect(() => {
    if (projectId) return;
    const requestedStarter = availableStarterId(new URLSearchParams(window.location.search).get('template'));
    if (!requestedStarter) return;
    setTemplateId(requestedStarter);
    setMode('starter');
    setFormOpen(true);
  }, [projectId]);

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
    if (mode === 'intent' && !prompt.trim()) return;
    createLock.current = true;
    setCreateError(null);
    setHandoffError(false);
    setRecovery(null);
    if (!workspaceSlug || !userId || !companyId) {
      setCreateError(t('programs.launcher.sessionUnavailable'));
      createLock.current = false;
      return;
    }
    const name = programName.trim() || t('programs.launcher.defaultProgramName');
    const request = mode === 'intent' ? prompt.trim() : '';
    const starter = STARTERS.find((item) => item.id === templateId && !item.comingSoon) ?? STARTERS[0];
    const config = request ? emptyMiniProgram(name) : starter.build();
    config.meta.title = name;
    const effectiveProjectId = projectId || selectedProjectId || undefined;
    try {
      const created = await createProgram.mutateAsync({
        name,
        ...(effectiveProjectId ? { project_id: effectiveProjectId } : {}),
        config: config as unknown as Record<string, unknown>,
      });
      if (!active.current) return;
      if (request) {
        const scope: ProgramIntentScope = {
          userId,
          companyId,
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
      if (active.current) setCreateError(t('programs.launcher.createError'));
    } finally {
      createLock.current = false;
    }
  }

  return (
    <>
      <VxButton variant="secondary" size="lg" leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        aria-expanded={formOpen} aria-controls="program-create-form" onClick={() => setFormOpen((open) => !open)}>
        {formOpen ? t('programs.launcher.closeCreateForm') : t('programs.launcher.newProgram')}
      </VxButton>

      {formOpen && (
        <VxCard id="program-create-form" padding="lg" className="w-full min-w-0 space-y-6">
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
            {!projectId && (projects?.length ?? 0) > 0 && (
              <label className="block text-vx-body font-semibold text-vx-ink">
                {t('programs.launcher.projectLabel')}
                <select
                  aria-label={t('programs.launcher.projectLabel')}
                  value={selectedProjectId}
                  onChange={(event) => setSelectedProjectId(event.target.value)}
                  className="mt-2 min-h-11 w-full rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 py-2 text-vx-body font-normal text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
                >
                  <option value="">{t('programs.launcher.noProject')}</option>
                  {projects!.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </label>
            )}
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
        <div role="alert" className="w-full min-w-0 break-words rounded-vx-md border border-vx-danger bg-vx-surface p-4 text-vx-body text-vx-ink">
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
    </>
  );
}
