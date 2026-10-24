'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api/client';
import { useRuntime } from '@/lib/miniProgram/runtime';
import type { MiniProgramConfig } from '@/lib/miniProgram/blocks';
import { validateRestoredDefinition, type ExecutionSnapshot, type SnapshotMeta } from '@/lib/miniProgram/snapshots';

export function ExecutionHistory({ programId, config, onRestore }: { programId: string; config: MiniProgramConfig; onRestore: (snapshot: ExecutionSnapshot) => void }) {
  const rt = useRuntime();
  const [list, setList] = useState<SnapshotMeta[]>([]), [label, setLabel] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [candidate, setCandidate] = useState<ExecutionSnapshot | null>(null);
  const request = useRef(0), retry = useRef<{ payload: string; key: string } | null>(null);
  const scope = useRef(programId); scope.current = programId;
  const base = `/api/v1/projects/programs/${encodeURIComponent(programId)}/snapshots`;
  const getList = async () => (await apiFetch<{ snapshots: SnapshotMeta[] }>(base)).snapshots;
  useEffect(() => {
    let live = true; setList([]); setCandidate(null); setError(''); request.current++; retry.current = null;
    void getList().then(rows => { if (live) setList(rows); }).catch(e => { if (live) setError(e instanceof Error ? e.message : 'Unable to load execution history'); });
    // Invalidate all in-flight operation generations when this scope unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { live = false; request.current++; };
    // Each mounted player is also keyed by user/company identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);
  async function save(status: 'draft' | 'final') {
    const token = ++request.current, program = programId;
    setBusy(true); setError('');
    try {
      validateRestoredDefinition(config);
      const content = { label: label.trim() || config.meta.title, status, definition: config, state: rt.rawState, results: { outputOf: rt.result.outputOf, vars: rt.result.vars } };
      const payload = JSON.stringify(content);
      const key = retry.current?.payload === payload ? retry.current.key : crypto.randomUUID();
      retry.current = { payload, key };
      await apiFetch(base, 'POST', { ...content, requestKey: key });
      const rows = await getList();
      if (token === request.current && program === scope.current) { setList(rows); retry.current = null; }
    } catch (e) { if (token === request.current) setError(e instanceof Error ? e.message : 'Unable to save execution. Your inputs are still here.'); }
    finally { if (token === request.current) setBusy(false); }
  }
  async function prepare(id: string) {
    const token = ++request.current; setBusy(true); setError('');
    try {
      const { snapshot } = await apiFetch<{ snapshot: ExecutionSnapshot }>(`${base}/${id}`);
      validateRestoredDefinition(snapshot.definition);
      if (token === request.current) setCandidate(snapshot);
    } catch (e) { if (token === request.current) setError(e instanceof Error ? e.message : 'Unable to restore execution'); }
    finally { if (token === request.current) setBusy(false); }
  }
  async function remove(id: string) {
    const token = ++request.current; setBusy(true); setError('');
    try { await apiFetch(`${base}/${id}`, 'DELETE'); const rows = await getList(); if (token === request.current) setList(rows); }
    catch (e) { if (token === request.current) setError(e instanceof Error ? e.message : 'Unable to remove execution'); }
    finally { if (token === request.current) setBusy(false); }
  }
  const button = 'min-h-[44px] rounded-vx-md border border-vx-line px-3 text-vx-label font-semibold text-vx-ink disabled:opacity-40';
  return <details className="mb-5 rounded-vx-md border border-vx-line p-4"><summary className="cursor-pointer font-semibold text-vx-ink">Execution history</summary>
    <p className="my-3 text-vx-body text-vx-ink-2">Save the inputs, parameters, results and program version together. Drafts may include incomplete inputs.</p>
    <label className="block text-vx-label">Execution name<input aria-label="Execution name" value={label} onChange={e => setLabel(e.target.value)} maxLength={200} className="saas-input my-2" /></label>
    <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy || rt.busy} onClick={() => void save('draft')}>Save execution draft</button>
      <button type="button" className={button} disabled={busy || rt.busy || !!rt.error} onClick={() => void save('final')}>Save final execution</button></div>
    {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
    {candidate && <div className="my-3 space-y-2 rounded-vx-md border border-vx-line p-3" role="region" aria-label="Confirm execution restore">
      <p>Restore {candidate.label}? This replaces current inputs and uses the saved program version.</p>
      <button type="button" className={button} onClick={() => { onRestore(candidate); setCandidate(null); }}>Restore execution</button>
      <button type="button" className={button} onClick={() => setCandidate(null)}>Cancel restore</button>
    </div>}
    <ul className="mt-3 space-y-2">{list.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2 border-t border-vx-line pt-2">
      <span className="min-w-0 flex-1 break-words">{item.label} · {item.status} · {new Date(item.created_at).toLocaleString()}</span>
      <button type="button" className={button} disabled={busy} onClick={() => void prepare(item.id)}>Review restore</button>
      <button type="button" className={button} disabled={busy} onClick={() => void remove(item.id)}>Remove from history</button>
    </li>)}</ul>
  </details>;
}
