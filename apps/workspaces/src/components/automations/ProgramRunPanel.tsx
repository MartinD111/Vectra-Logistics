'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api/client';
import { workflowsApi, type Workflow, type WorkflowRun, type ProgramExecutionDetail } from '@/lib/api/workflows.api';
import { evaluateProgramExecution } from '@/lib/automations/programExecution';
import { ProgramRunRequests } from '@/lib/automations/programRunRequests';
import type { ExecutionSnapshot, SnapshotMeta } from '@/lib/miniProgram/snapshots';

export function ProgramRunPanel({ workflow, onChanged, onClose }: { workflow: Workflow; onChanged: () => Promise<void>; onClose: () => void }) {
  const params = useParams<{ slug: string }>();
  const { user } = useAuth();
  const action = workflow.graph.nodes.find(node => node.kind === 'action.program.run');
  const program = action?.kind === 'action.program.run' ? action.config.program_id : '';
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]), [source, setSource] = useState('');
  const [history, setHistory] = useState<WorkflowRun[]>([]), [current, setCurrent] = useState<ProgramExecutionDetail | null>(null);
  const [result, setResult] = useState<ExecutionSnapshot | null>(null), [error, setError] = useState('');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [reload, setReload] = useState(0);
  const active = useRef(true), operation = useRef<AbortController | null>(null), locked = useRef(false);
  const pending = useRef<ProgramRunRequests | null>(null);
  if (!pending.current) pending.current = new ProgramRunRequests({
    company: workflow.tenant_id, user: user?.id ?? '', workspace: params.slug, workflow: workflow.id, program,
  });
  const requests = pending.current;
  const canStart = !!user?.id && user.company_id === workflow.tenant_id && workflow.status === 'active';
  const missingResult = current?.run.status === 'succeeded' && !!current.execution.result_snapshot_id && !result;
  const startDisabled = !source || !canStart || current?.run.status === 'running' || missingResult;
  const base = `/api/v1/projects/programs/${encodeURIComponent(program)}/snapshots`;

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; operation.current?.abort(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void Promise.all([
      apiFetch<{ snapshots: SnapshotMeta[] }>(base, undefined, undefined, { signal: controller.signal }),
      workflowsApi.history(workflow.id, controller.signal),
    ]).then(([data, runs]) => {
      if (!controller.signal.aborted) { setSnapshots(data.snapshots); setHistory(runs.filter(run => run.trigger_type === 'program')); }
    }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Nalaganje ni uspelo.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [base, workflow.id, reload]);

  async function showResult(detail: ProgramExecutionDetail, signal: AbortSignal) {
    if (!detail.execution.result_snapshot_id) return;
    const url = `/api/v1/projects/programs/${encodeURIComponent(detail.execution.program_id)}/snapshots/${detail.execution.result_snapshot_id}`;
    const value = await apiFetch<{ snapshot: ExecutionSnapshot }>(url, undefined, undefined, { signal });
    if (active.current && !signal.aborted) setResult(value.snapshot);
  }
  function remember(detail: ProgramExecutionDetail) {
    setCurrent(detail);
    if (detail.execution.program_id === program && ['failed', 'succeeded'].includes(detail.run.status)) {
      requests.finish(detail.execution.input_snapshot_id, detail.run.idempotency_key);
    }
  }
  async function refreshHistory(signal: AbortSignal) {
    const runs = await workflowsApi.history(workflow.id, signal);
    if (active.current && !signal.aborted) setHistory(runs.filter(item => item.trigger_type === 'program'));
  }
  async function openRun(runId: string) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(''); setResult(null); setCurrent(null); setSource('');
    operation.current?.abort();
    const controller = new AbortController(); operation.current = controller;
    try {
      const detail = await workflowsApi.programExecution(workflow.id, runId, controller.signal);
      if (!active.current || controller.signal.aborted) return;
      remember(detail);
      if (detail.execution.program_id === program) setSource(detail.execution.input_snapshot_id);
      await showResult(detail, controller.signal);
    } catch (reason) { if (active.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Izvedbe ni mogoče odpreti.'); }
    finally { locked.current = false; if (active.current) setBusy(false); }
  }
  async function run(resume?: ProgramExecutionDetail) {
    if (locked.current || (!resume && startDisabled)) return;
    locked.current = true; setBusy(true); setError(''); setResult(null);
    if (!resume) setCurrent(null);
    operation.current?.abort();
    const controller = new AbortController(); operation.current = controller;
    try {
      const detail = resume
        ? await workflowsApi.programExecution(workflow.id, resume.run.id, controller.signal)
        : await workflowsApi.startProgram(workflow.id, source, requests.begin(source), controller.signal);
      if (!active.current || controller.signal.aborted) return;
      remember(detail);
      if (detail.run.status !== 'running') {
        await Promise.all([showResult(detail, controller.signal), refreshHistory(controller.signal), onChanged()]);
        return;
      }
      let completion: Parameters<typeof workflowsApi.completeProgram>[2];
      try { completion = { results: await evaluateProgramExecution(detail, controller.signal) }; }
      catch (reason) {
        if (controller.signal.aborted || !active.current) return;
        completion = { error: (reason instanceof Error ? reason.message : 'Izračun ni uspel.').slice(0, 1000) };
      }
      if (!active.current || controller.signal.aborted) return;
      const completed = await workflowsApi.completeProgram(workflow.id, detail.run.id, completion, controller.signal);
      if (!active.current || controller.signal.aborted) return;
      remember(completed);
      await Promise.all([showResult(completed, controller.signal), refreshHistory(controller.signal), onChanged()]);
    } catch (reason) {
      if (active.current && !controller.signal.aborted) {
        setError(`${reason instanceof Error ? reason.message : 'Zagon ni uspel.'} Izvedbo lahko varno nadaljuješ ali ponovno odpreš iz zgodovine.`);
        // Start may have committed before its HTTP response was lost.
        void refreshHistory(controller.signal).catch(() => {});
      }
    } finally { locked.current = false; if (active.current) setBusy(false); }
  }
  const output = result?.results.outputOf ?? {};
  // PostgreSQL JSONB object order can differ from the saved evaluation order.
  const lastBlock = result?.definition.blocks.at(-1);
  const rows = lastBlock && Array.isArray(output[lastBlock.id]) ? output[lastBlock.id] : [];
  const button = 'min-h-11 rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 py-2 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition';
  const primaryButton = 'min-h-11 rounded-vx-md bg-vx-accent px-4 py-2 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition';
  return (
    <section aria-label="Zagon mini programa" className="mb-6 min-w-0 rounded-vx-lg border border-vx-line bg-vx-surface p-4 text-vx-ink sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-vx-heading font-semibold text-vx-ink break-words">{workflow.name}</h2>
          <p className="mt-1 text-vx-body text-vx-ink-2">Izračun teče v odprtem brskalniku. Vhodni posnetek določa podatke in različico programa.</p>
        </div>
        <button type="button" className={button} onClick={onClose} disabled={busy}>Zapri</button>
      </div>
      <Link
        className="inline-flex min-h-11 items-center text-vx-body font-semibold underline text-vx-accent rounded-vx-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
        href={`/w/${encodeURIComponent(params?.slug ?? '')}/programs/${encodeURIComponent(program)}/run`}
      >
        Odpri mini program za pripravo vhodov ali obnovitev rezultata
      </Link>
      {error && <p role="alert" className="text-vx-body text-vx-danger break-words">{error}</p>}
      {loading ? <p role="status" className="text-vx-body text-vx-ink-2">Nalagam vhode in zgodovino …</p> : <>
        {!snapshots.length && <p className="text-vx-body text-vx-ink-2">Še nimaš vhodnih posnetkov. V mini programu naloži podatke in shrani osnutek izvedbe.</p>}
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-64 text-vx-body text-vx-ink-2">Vhodni posnetek
            <select
              className="mt-1 min-h-11 w-full min-w-0 rounded-vx-md border border-vx-line-strong bg-vx-surface-2 p-2 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
              value={source}
              disabled={busy}
              onChange={event => { setSource(event.target.value); setCurrent(null); setResult(null); setError(''); }}
            >
              <option value="">Izberi shranjene vhode</option>
              {snapshots.map(snapshot => <option key={snapshot.id} value={snapshot.id}>{snapshot.label} · {snapshot.status} · {new Date(snapshot.created_at).toLocaleString('sl-SI')}</option>)}
            </select>
          </label>
          <button type="button" className={primaryButton} disabled={busy || startDisabled} onClick={() => void run()}>{source && requests.read(source) ? 'Preveri in nadaljuj zagon' : 'Zaženi'}</button>
          <button type="button" className={button} disabled={busy} onClick={() => setReload(value => value + 1)}>Osveži</button>
        </div>
        {workflow.status !== 'active' && <p className="text-vx-body text-vx-ink-2">Avtomatizacija je ustavljena. Novi zagoni so onemogočeni.</p>}
      </>}
      {busy && <p role="status" className="text-vx-body text-vx-ink-2">Izvajam zahtevo …</p>}
      {current && <div className="space-y-2 text-vx-body">
        <p role="status">Stanje: <strong>{({ running: 'V teku', succeeded: 'Uspešno', failed: 'Napaka', queued: 'V čakalni vrsti' })[current.run.status]}</strong></p>
        {current.run.error_text && <p role="alert" className="text-vx-danger break-words">{current.run.error_text}</p>}
        {current.run.status === 'running' && <button type="button" className={button} disabled={busy} onClick={() => void run(current)}>Nadaljuj izvedbo</button>}
        {current.run.status === 'failed' && source && !requests.read(source) && <button type="button" className={button} disabled={busy || !canStart} onClick={() => void run()}>Ponovi zagon</button>}
        {missingResult && !busy && <button type="button" className={button} onClick={() => void openRun(current.run.id)}>Ponovno naloži rezultat</button>}
      </div>}
      {result && <div className="space-y-2">
        <h3 className="text-vx-body font-semibold text-vx-ink">Rezultat je shranjen</h3>
        <p className="text-vx-body text-vx-ink-2">Število podatkovnih izhodov je {Object.keys(output).length}. Zadnji izhod ima {rows.length} vrstic. Celotno izvedbo obnoviš v zgodovini mini programa.</p>
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-vx-md border border-vx-line bg-vx-canvas p-3 font-mono text-vx-label text-vx-ink">{JSON.stringify(rows.slice(0, 10), null, 2)}</pre>
      </div>}
      <div className="border-t border-vx-line pt-4">
        <h3 className="text-vx-body font-semibold text-vx-ink mb-2">Zgodovina izvedb</h3>
        {!history.length && <p className="text-vx-body text-vx-ink-2">Še ni izvedb.</p>}
        <ul className="space-y-2">{history.map(item => <li key={item.id}>
          <button type="button" disabled={busy} onClick={() => void openRun(item.id)} className={`${button} w-full text-left break-words`}>
            {new Date(item.created_at).toLocaleString('sl-SI')} · {({ running: 'V teku — odpri za nadaljevanje', succeeded: 'Uspešno', failed: 'Napaka', queued: 'V čakalni vrsti' })[item.status]}
          </button>
        </li>)}</ul>
      </div>
    </section>
  );
}
