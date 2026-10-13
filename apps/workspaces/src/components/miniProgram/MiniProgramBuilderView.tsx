'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Save, Play, Loader2, Undo2, Redo2 } from 'lucide-react';
import { sessionIdentity } from '@vectra/auth';
import { useAuth } from '@/context/AuthContext';
import { useUpdateProgram } from '@/lib/hooks/useProjects';
import type { Program } from '@/lib/api/projects.api';
import { isMiniProgramConfig, emptyMiniProgram, type MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { ConfigHistory, sameConfig } from '@/lib/miniProgram/editorCommands';
import { applyPatch, type AiTask, type PatchOperation } from '@/lib/miniProgram/aiPatch';
import MiniProgramBuilder from './MiniProgramBuilder';
import AiGeneratePanel from './AiGeneratePanel';

export default function MiniProgramBuilderView({ program }: { program: Program }) {
  const { user } = useAuth();
  return <MiniProgramSession key={`${program.id}:${sessionIdentity(user)}`} program={program} />;
}

function MiniProgramSession({ program }: { program: Program }) {
  const auth = useAuth();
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
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTask, setAiTask] = useState<AiTask>('change');
  const [aiIntent, setAiIntent] = useState(0);
  const aiButton = useRef<HTMLButtonElement>(null);
  const aiInitiator = useRef<HTMLButtonElement | null>(null);
  const alive = useRef(true);
  const saveSequence = useRef(0);
  const saveLock = useRef(false);
  const lastStatus = useRef<'draft' | 'published'>('draft');
  const dirty = !sameConfig(config, savedConfig);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setAiOpen(false); }, [auth.token]);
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
  const undo = () => { setConfig(history.current!.undo()); bumpRevision(); setAnnouncement('Change undone.'); };
  const redo = () => { setConfig(history.current!.redo()); bumpRevision(); setAnnouncement('Change restored.'); };
  const closeAi = () => { setAiOpen(false); (aiInitiator.current?.isConnected ? aiInitiator.current : aiButton.current)?.focus(); };
  const applyAi = (operations: PatchOperation[], baseRevision: number, target: string | null): string | null => {
    if (revisionRef.current !== baseRevision || !alive.current) return 'Your draft changed after this request. Generate a new proposal before applying changes.';
    try {
      const next = applyPatch(history.current!.current, operations, target);
      history.current!.commit(); change(next);
      if (revisionRef.current === baseRevision) bumpRevision();
      return null;
    } catch (error) { return error instanceof Error ? error.message : 'These changes cannot be applied together.'; }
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
        else setSaveError('Session changed. Reopen this program before saving.');
      }
    } catch (error) {
      if (alive.current && sequence === saveSequence.current) setSaveError(error instanceof Error ? error.message : 'Changes could not be saved. Your draft is still here. Try again.');
    } finally {
      if (alive.current && sequence === saveSequence.current) { setSaving(false); saveLock.current = false; }
    }
  }
  const buttonClass = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800';
  return <section aria-label="Mini program editor" className="workspace-program-editor min-h-[calc(100vh-64px)] bg-white text-slate-900 dark:bg-dark-bg dark:text-slate-100" onKeyDown={event => {
    const target = event.target as HTMLElement;
    if (target.isContentEditable || target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]') || event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
    else if (event.ctrlKey && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
  }}>
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-6">
      <div className="workspace-program-toolbar flex flex-wrap items-center justify-between gap-4">
        {program.project_id && <Link href={`/projects/${program.project_id}`} className={buttonClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Project</Link>}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span role="status" aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
          <button type="button" aria-label="Undo" className={buttonClass} disabled={!history.current.canUndo} onClick={undo}><Undo2 className="h-4 w-4" aria-hidden="true" />Undo</button>
          <button type="button" aria-label="Redo" className={buttonClass} disabled={!history.current.canRedo} onClick={redo}><Redo2 className="h-4 w-4" aria-hidden="true" />Redo</button>
          <button type="button" ref={aiButton} className={buttonClass} aria-expanded={aiOpen} aria-controls={aiOpen ? 'inline-ai-copilot' : undefined} onClick={event => {
            aiInitiator.current = event.currentTarget; setAiIntent(value => value + 1); setAiTask(config.blocks.length ? 'change' : 'create'); setAiOpen(true);
          }}>Ask AI</button>
          <Link href={`/programs/${program.id}/run`} target="_blank" rel="noopener noreferrer" aria-label="Open saved version — opens the last saved version in a new tab" className={buttonClass}><Play className="h-4 w-4" aria-hidden="true" />Open saved version</Link>
          <button type="button" onClick={() => void save('draft')} disabled={saving} className={`${buttonClass} bg-primary-600 !text-white hover:!bg-primary-700`}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}Save draft
          </button>
          <button type="button" onClick={() => void save('published')} disabled={saving || !config.blocks.length} className={buttonClass}>Publish</button>
        </div>
      </div>
      <p role="status" aria-live="polite" className="mb-4 text-sm text-slate-600 dark:text-slate-300">{announcement}</p>
      {saveError && <div role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400"><p>Changes could not be saved. Your draft is still here. Try again.</p><p>{saveError}</p><button type="button" className={buttonClass} disabled={saving} onClick={() => void save(lastStatus.current)}>Retry save</button></div>}
      <MiniProgramBuilder config={config} onChange={change} onCommit={() => history.current!.commit()} onSelectionChange={setSelectedId}
        onAskAi={(id, initiator) => { aiInitiator.current = initiator; setAiIntent(value => value + 1); setSelectedId(id); setAiTask('selected'); setAiOpen(true); }}
        headerSlot={aiOpen ? <AiGeneratePanel key={aiIntent} config={config} revision={revision} selectedId={selectedId} initialTask={aiTask} onClose={closeAi} onApply={applyAi} /> : null} />
    </div>
  </section>;
}
