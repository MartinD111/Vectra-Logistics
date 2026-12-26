'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Play, Redo2, Save, Undo2 } from 'lucide-react';
import { sessionIdentity } from '@vectra/auth';
import { useT } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useUpdateProgram } from '@/lib/hooks/useProjects';
import type { Program } from '@/lib/api/projects.api';
import { isMiniProgramConfig, emptyMiniProgram, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { ConfigHistory, sameConfig } from '@/lib/miniProgram/editorCommands';
import { applyPatch, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';
import { clearProgramIntentHandoff, readProgramIntentHandoff, type ProgramIntentHandoff, type ProgramIntentScope } from '@/lib/miniProgram/programIntentHandoff';
import MiniProgramBuilder from './MiniProgramBuilder';
import AiChatBuilder from './AiChatBuilder';

export default function MiniProgramBuilderView({ program, workspaceSlug }: { program: Program; workspaceSlug: string }) {
  const { user } = useAuth();
  return <MiniProgramSession key={`${program.id}:${sessionIdentity(user)}`} program={program} workspaceSlug={workspaceSlug} />;
}

function MiniProgramSession({ program, workspaceSlug }: { program: Program; workspaceSlug: string }) {
  const auth = useAuth();
  const { t } = useT();
  const activeAuth = useRef(auth);
  activeAuth.current = auth;
  const update = useUpdateProgram(program.id);
  const history = useRef<ConfigHistory | null>(null);
  if (!history.current) history.current = new ConfigHistory(isMiniProgramConfig(program.config) ? program.config : emptyMiniProgram(program.name));
  const [config, setConfig] = useState(history.current.current);
  const [savedConfig, setSavedConfig] = useState(config);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [revision, setRevision] = useState(0);
  const revisionRef = useRef(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(true);
  const [aiTask, setAiTask] = useState<AiTask>(config.blocks.length ? 'change' : 'create');
  const [aiIntent, setAiIntent] = useState(0);
  const [intentHandoff, setIntentHandoff] = useState<ProgramIntentHandoff | null>(null);
  const aiButton = useRef<HTMLButtonElement>(null);
  const aiInitiator = useRef<HTMLButtonElement | null>(null);
  const alive = useRef(true);
  const saveSequence = useRef(0);
  const saveLock = useRef(false);
  const lastStatus = useRef<'draft' | 'published'>('draft');
  const previousToken = useRef(auth.token);
  const dirty = !sameConfig(config, savedConfig);
  const baseButtonClass = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-vx-md px-3 text-vx-label font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent disabled:opacity-40';
  const secondaryButtonClass = `${baseButtonClass} border border-vx-line-strong bg-vx-surface text-vx-ink hover:bg-vx-surface-2`;
  const primaryButtonClass = `${baseButtonClass} bg-vx-accent text-vx-accent-fg hover:brightness-95`;

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (previousToken.current !== auth.token) setAiOpen(false);
    previousToken.current = auth.token;
  }, [auth.token]);
  useEffect(() => {
    const user = auth.user;
    if (!user?.id || !user.company_id || !workspaceSlug) return;
    const scope: ProgramIntentScope = { userId: user.id, companyId: user.company_id, workspaceSlug, programId: program.id };
    const handoff = readProgramIntentHandoff(scope);
    setIntentHandoff(handoff);
    if (handoff) {
      setAiTask('create');
      setAiOpen(true);
      setAiIntent(value => value + 1);
    }
  }, [auth.user?.id, auth.user?.company_id, program.id, workspaceSlug]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => { const timer = setTimeout(() => history.current?.commit(), 400); return () => clearTimeout(timer); }, [config]);

  const bumpRevision = () => setRevision(++revisionRef.current);
  const change = (next: MiniProgramConfig, field?: string) => {
    const previous = history.current!.current;
    const applied = history.current!.apply(next, field);
    if (applied !== previous) bumpRevision();
    setConfig(applied);
  };
  const undo = () => { setConfig(history.current!.undo()); bumpRevision(); setAnnouncement(t('programs.builder.announcementUndone')); };
  const redo = () => { setConfig(history.current!.redo()); bumpRevision(); setAnnouncement(t('programs.builder.announcementRestored')); };
  const resolveIntent = () => {
    const user = activeAuth.current.user;
    if (user?.id && user.company_id) clearProgramIntentHandoff({ userId: user.id, companyId: user.company_id, workspaceSlug, programId: program.id });
    setIntentHandoff(null);
  };
  const closeAi = () => { setAiOpen(false); aiInitiator.current?.isConnected ? aiInitiator.current.focus() : aiButton.current?.focus(); };
  const openAi = (initiator: HTMLButtonElement, id: string | null = null) => {
    aiInitiator.current = initiator;
    setSelectedId(id); setAiTask(id ? 'selected' : config.blocks.length ? 'change' : 'create');
    setAiIntent(value => value + 1); setAiOpen(true);
  };
  const selectBlock = (id: string | null) => {
    setSelectedId(id); setAiTask(id ? 'selected' : config.blocks.length ? 'change' : 'create');
  };
  const applyAi = (operations: PatchOperation[], baseRevision: number, target: string | null): string | null => {
    if (revisionRef.current !== baseRevision || !alive.current) return t('programs.ai.stale');
    try {
      const next = applyPatch(history.current!.current, operations, target);
      history.current!.commit(); change(next);
      if (revisionRef.current === baseRevision) bumpRevision();
      return null;
    } catch (error) { return error instanceof Error ? error.message : t('programs.ai.cannotApplyPrefix'); }
  };
  async function save(status: 'draft' | 'published') {
    if (saveLock.current) return;
    saveLock.current = true;
    lastStatus.current = status;
    const snapshot = history.current!.current, sequence = ++saveSequence.current;
    const identity = sessionIdentity(auth.user), token = auth.token;
    history.current!.commit();
    setSaveError(null); setSaving(true);
    try {
      await update.mutateAsync({ config: snapshot as unknown as Record<string, unknown>, status, name: snapshot.meta.title });
      if (alive.current && sequence === saveSequence.current) {
        if (identity === sessionIdentity(activeAuth.current.user) && token === activeAuth.current.token) setSavedConfig(snapshot);
        else setSaveError(t('programs.builder.sessionChanged'));
      }
    } catch {
      if (alive.current && sequence === saveSequence.current) setSaveError(t('programs.builder.saveFailure'));
    } finally {
      if (alive.current && sequence === saveSequence.current) { setSaving(false); saveLock.current = false; }
    }
  }

  return <section aria-label={t('programs.builder.editorLabel')} className="min-h-[calc(100vh-64px)] bg-vx-canvas text-vx-ink" onKeyDown={event => {
    const target = event.target as HTMLElement;
    if (target.isContentEditable || target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]') || event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
    else if (event.ctrlKey && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
  }}>
    <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vx-line pb-4">
        {program.project_id && <Link href={`/w/${encodeURIComponent(workspaceSlug)}/projects/${encodeURIComponent(program.project_id)}`} className={secondaryButtonClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" />{t('programs.builder.project')}</Link>}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span role="status" aria-live="polite" className="mr-1 text-vx-label text-vx-ink-2">{saving ? t('programs.builder.saving') : dirty ? t('programs.builder.unsaved') : t('programs.builder.saved')}</span>
          <button type="button" aria-label={t('programs.builder.undo')} className={secondaryButtonClass} disabled={!history.current.canUndo} onClick={undo}><Undo2 className="h-4 w-4" aria-hidden="true" />{t('programs.builder.undo')}</button>
          <button type="button" aria-label={t('programs.builder.redo')} className={secondaryButtonClass} disabled={!history.current.canRedo} onClick={redo}><Redo2 className="h-4 w-4" aria-hidden="true" />{t('programs.builder.redo')}</button>
          <button type="button" ref={aiButton} className={primaryButtonClass} aria-expanded={aiOpen} aria-controls="inline-ai-copilot" onClick={event => openAi(event.currentTarget)}>{t('programs.builder.askAi')}</button>
          <Link href={`/w/${encodeURIComponent(workspaceSlug)}/programs/${encodeURIComponent(program.id)}/run`} target="_blank" rel="noopener noreferrer" aria-label={`${t('programs.builder.openSaved')} — ${t('programs.builder.openSavedDescription')}`} className={secondaryButtonClass}><Play className="h-4 w-4" aria-hidden="true" />{t('programs.builder.openSaved')}</Link>
          <button type="button" onClick={() => void save('draft')} disabled={saving} className={secondaryButtonClass}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{t('programs.builder.saveDraft')}
          </button>
          <button type="button" onClick={() => void save('published')} disabled={saving || !config.blocks.length} className={secondaryButtonClass}>{t('programs.builder.publish')}</button>
        </div>
      </div>
      <p role="status" aria-live="polite" className="min-h-6 py-2 text-vx-label text-vx-ink-2">{announcement}</p>
      {saveError && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-vx-md border border-vx-danger bg-vx-risk-r-bg p-3 text-vx-body text-vx-risk-r-fg shadow-vx-1">
        <p>{saveError}</p><button type="button" className={secondaryButtonClass} disabled={saving} onClick={() => void save(lastStatus.current)}>{t('programs.builder.saveRetry')}</button>
      </div>}
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(320px,0.84fr)_minmax(0,1.16fr)]">
        <div className="min-w-0" aria-label={t('programs.ai.panelLabel')}>
          <div hidden={!aiOpen}><AiChatBuilder config={config} revision={revision} selectedId={selectedId} intentVersion={aiIntent}
            initialTask={aiTask} initialPrompt={intentHandoff?.prompt ?? ''} onClose={closeAi}
            onIntentResolved={resolveIntent} onApply={applyAi} /></div>
          {!aiOpen && (
            <div className="rounded-vx-lg border border-vx-line bg-vx-surface p-5 shadow-vx-1">
              <p className="text-vx-body text-vx-ink-2">{t('programs.ai.intro')}</p>
              <button type="button" className={`${primaryButtonClass} mt-3`} onClick={event => openAi(event.currentTarget)}>{t('programs.builder.askAi')}</button>
            </div>
          )}
        </div>
        <section aria-labelledby="program-builder-heading" className="min-w-0 rounded-vx-lg border border-vx-line bg-vx-surface p-4 shadow-vx-1 sm:p-6">
          <h2 id="program-builder-heading" className="mb-5 text-vx-heading font-semibold text-vx-ink">{t('programs.builder.title')}</h2>
          <MiniProgramBuilder config={config} selectedId={selectedId} onSelectionChange={selectBlock}
            onCreateAi={initiator => openAi(initiator)} onAskAi={(id, initiator) => openAi(initiator, id)} />
        </section>
      </div>
    </div>
  </section>;
}
