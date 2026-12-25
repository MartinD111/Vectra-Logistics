import type { RefObject } from 'react';

export type ProposalOp = 'insert' | 'update' | 'move' | 'remove';

interface Description {
  label: string;
  changes: { field: string; before: string; after: string }[];
  note?: string;
}
interface Props {
  reviewRef: RefObject<HTMLDivElement>;
  rows: { checked: boolean; description: Description | null; op?: ProposalOp }[];
  busy: boolean;
  stale: boolean;
  staleMessage: string;
  editedError: string | null;
  selectedError: string | null;
  copy: { title: string; body: string; applySelected: string; applyAll: string; rejectSelected: string; rejectAll: string };
  onToggle: (index: number, checked: boolean) => void;
  onSelectAll: () => void;
  onApply: (all: boolean) => void;
  onReject: (all: boolean) => void;
  onRefine: () => void;
}
const button = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md px-3.5 py-2 text-vx-body font-semibold text-vx-ink transition-colors hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent disabled:opacity-40';
const secondaryButton = `${button} border border-vx-line bg-vx-surface`;
const fields: Record<string, string> = {
  text: 'Content', html: 'Formatted content', title: 'Title', span: 'Block width', level: 'Heading level',
  style: 'List style', items: 'Checklist items', rows: 'Table cells', programId: 'Program link',
};

const opMeta: Record<ProposalOp, { label: string; className: string }> = {
  insert: { label: 'Insert', className: 'bg-vx-accent-soft text-vx-accent' },
  update: { label: 'Update', className: 'border border-vx-line-strong bg-vx-surface-2 text-vx-ink' },
  move: { label: 'Move', className: 'border border-vx-line bg-vx-surface-2 text-vx-ink-2' },
  remove: { label: 'Remove', className: 'bg-vx-risk-r-bg text-vx-risk-r-fg' },
};

function resolveOp(row: { op?: ProposalOp; description: Description | null }): ProposalOp | null {
  if (row.op && row.op in opMeta) return row.op;
  const firstWord = row.description?.label.trim().split(/\s+/)[0]?.toLowerCase();
  if (firstWord === 'insert' || firstWord === 'update' || firstWord === 'move' || firstWord === 'remove') {
    return firstWord;
  }
  return null;
}

/** Pure presentational review: no proposed HTML, persistence, provider calls or patch execution. */
export function renderPageProposalReview({ reviewRef, rows, busy, stale, staleMessage, editedError,
  selectedError, copy, onToggle, onSelectAll, onApply, onReject, onRefine }: Props) {
  const selected = rows.filter(row => row.checked).length;
  return <div ref={reviewRef} tabIndex={-1} role="region" aria-label="Review page changes"
    className="copilot-review mt-6 min-w-0 border-t border-vx-line pt-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-vx-heading font-semibold text-vx-ink">{copy.title}</h3>
      <span className="inline-flex items-center rounded-vx-full bg-vx-surface-2 px-2.5 py-0.5 text-vx-label font-semibold text-vx-ink-2">
        {selected} of {rows.length} changes selected
      </span>
    </div>
    <p className="mt-2 text-vx-label text-vx-ink-2">{copy.body}</p>
    {stale && <p role="alert" className="mt-3 rounded-vx-md border border-vx-line bg-vx-risk-r-bg px-3 py-2 text-vx-label font-medium text-vx-risk-r-fg">{staleMessage}</p>}
    {editedError && <p role="alert" className="mt-3 rounded-vx-md border border-vx-line bg-vx-risk-r-bg px-3 py-2 text-vx-label font-medium text-vx-risk-r-fg">{editedError}</p>}
    {selectedError && selectedError !== editedError && <p role="alert" className="mt-3 rounded-vx-md border border-vx-line bg-vx-risk-r-bg px-3 py-2 text-vx-label font-medium text-vx-risk-r-fg">Selected changes cannot be applied together: {selectedError} The preview shows the original proposal.</p>}
    <ol aria-label="Proposed page changes" className="mt-4 min-w-0 space-y-3">
      {rows.map((row, index) => {
        const op = resolveOp(row);
        const badge = op ? opMeta[op] : null;
        return <li key={index} className={`min-w-0 rounded-vx-md border p-3 shadow-vx-1 transition-colors ${row.checked ? 'border-vx-line bg-vx-surface' : 'border-vx-line bg-vx-surface-2'}`}>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-vx-label font-semibold text-vx-ink [overflow-wrap:anywhere]">
            <input type="checkbox" checked={row.checked} disabled={busy}
              className="h-5 w-5 shrink-0 accent-vx-accent focus-visible:ring-2 focus-visible:ring-vx-accent"
              onChange={event => onToggle(index, event.target.checked)} />
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              {badge && <span className={`inline-flex shrink-0 items-center rounded-vx-full px-2 py-0.5 text-[11px] font-semibold leading-none ${badge.className}`}>{badge.label}</span>}
              <span className="min-w-0 [overflow-wrap:anywhere]">Change {index + 1}: {row.description?.label ?? 'Invalid change'}</span>
            </span>
          </label>
          {row.description && <details open={rows.length === 1} className="min-w-0">
            <summary className="flex min-h-[44px] cursor-pointer items-center rounded-vx-md px-1 text-vx-label font-medium text-vx-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">Review change {index + 1}</summary>
            {!row.checked && <p className="mb-2 rounded-vx-sm border border-vx-line bg-vx-surface px-2.5 py-1.5 text-vx-label text-vx-ink-2">Excluded. This shows the original proposal.</p>}
            <dl className="mt-2 min-w-0 space-y-2.5 text-vx-label [overflow-wrap:anywhere]">
              {row.description.changes.map(change => <div key={change.field} className="grid min-w-0 grid-cols-1 gap-2 rounded-vx-sm border border-vx-line bg-vx-surface-2 p-2.5 sm:grid-cols-2">
                <dt className="min-w-0 text-[11px] font-semibold uppercase tracking-wide text-vx-ink-2 sm:col-span-2">{fields[change.field] ?? change.field}</dt>
                <dd className="min-w-0 whitespace-pre-wrap rounded-vx-sm border border-vx-line bg-vx-surface px-2.5 py-2 text-vx-ink-2 [overflow-wrap:anywhere]"><span className="font-semibold text-vx-ink-2">Before: </span>{change.before}</dd>
                <dd className="min-w-0 whitespace-pre-wrap rounded-vx-sm border border-vx-line-strong bg-vx-surface px-2.5 py-2 text-vx-ink [overflow-wrap:anywhere]"><span className="font-semibold text-vx-accent">After: </span>{change.after}</dd>
              </div>)}
              {row.description.note && <div className="min-w-0 rounded-vx-sm border border-vx-line bg-vx-surface-2 px-2.5 py-2"><dt className="sr-only">About this change</dt><dd className="min-w-0 text-vx-ink-2 [overflow-wrap:anywhere]">{row.description.note}</dd></div>}
            </dl>
          </details>}
        </li>;
      })}
    </ol>
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className={`${button} bg-vx-accent !text-vx-accent-fg`} disabled={busy || stale || !!selectedError || !selected} onClick={() => onApply(false)}>{copy.applySelected}</button>
      {selected < rows.length && !stale
        ? <button type="button" className={secondaryButton} disabled={busy} onClick={onSelectAll}>Select all changes</button>
        : <button type="button" className={secondaryButton} disabled={busy || stale || !!editedError} onClick={() => onApply(true)}>{copy.applyAll}</button>}
      <button type="button" className={button} disabled={busy || !selected} onClick={() => onReject(false)}>{copy.rejectSelected}</button>
      <button type="button" className={button} disabled={busy} onClick={() => onReject(true)}>{copy.rejectAll}</button>
      <button type="button" className={button} disabled={busy} onClick={onRefine}>Revise request</button>
    </div>
  </div>;
}
