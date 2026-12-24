import type { RefObject } from 'react';

interface Description {
  label: string;
  changes: { field: string; before: string; after: string }[];
  note?: string;
}
interface Props {
  reviewRef: RefObject<HTMLDivElement>;
  rows: { checked: boolean; description: Description | null }[];
  busy: boolean;
  stale: boolean;
  staleMessage: string;
  editedError: string | null;
  selectedError: string | null;
  copy: { title: string; body: string; applySelected: string; applyAll: string; rejectSelected: string; rejectAll: string };
  onToggle: (index: number, checked: boolean) => void;
  onApply: (all: boolean) => void;
  onReject: (all: boolean) => void;
  onRefine: () => void;
}
const button = 'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md px-3 py-2 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent disabled:opacity-40';
const fields: Record<string, string> = {
  text: 'Content', html: 'Formatted content', span: 'Block width', level: 'Heading level',
  style: 'List style', items: 'Checklist items', rows: 'Table cells', programId: 'Program link',
};

/** Pure presentational review: no proposed HTML, persistence, provider calls or patch execution. */
export function renderPageProposalReview({ reviewRef, rows, busy, stale, staleMessage, editedError,
  selectedError, copy, onToggle, onApply, onReject, onRefine }: Props) {
  const selected = rows.filter(row => row.checked).length;
  return <div ref={reviewRef} tabIndex={-1} role="region" aria-label="Review page changes"
    className="copilot-review mt-6 min-w-0 border-t border-vx-line pt-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
    <h3 className="text-vx-heading font-semibold">{copy.title}</h3>
    <p className="mt-2 text-vx-label text-vx-ink-2">{copy.body}</p>
    <p className="mt-3 text-vx-label font-semibold">{selected} of {rows.length} changes selected</p>
    {stale && <p role="alert" className="mt-3 text-vx-label text-vx-danger">{staleMessage}</p>}
    {editedError && <p role="alert" className="mt-3 text-vx-label text-vx-danger">{editedError}</p>}
    {selectedError && selectedError !== editedError && <p role="alert" className="mt-3 text-vx-label text-vx-danger">Selected changes cannot be applied together: {selectedError}</p>}
    <ol aria-label="Proposed page changes" className="mt-3 min-w-0 space-y-3">
      {rows.map((row, index) => <li key={index} className="min-w-0 rounded-vx-md border border-vx-line p-3">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-vx-label font-semibold [overflow-wrap:anywhere]">
          <input type="checkbox" checked={row.checked} disabled={busy}
            className="h-5 w-5 shrink-0 accent-vx-accent focus-visible:ring-2 focus-visible:ring-vx-accent"
            onChange={event => onToggle(index, event.target.checked)} />
          <span className="min-w-0">Change {index + 1}: {row.description?.label ?? 'Invalid change'}</span>
        </label>
        {row.description && <details open={rows.length === 1} className="min-w-0">
          <summary className="flex min-h-[44px] cursor-pointer items-center rounded-vx-md text-vx-label text-vx-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">Review change {index + 1}</summary>
          <dl className="mt-2 min-w-0 space-y-3 text-vx-label [overflow-wrap:anywhere]">
            {row.description.changes.map(change => <div key={change.field} className="min-w-0">
              <dt className="font-semibold">{fields[change.field] ?? change.field}</dt>
              <dd className="mt-1 whitespace-pre-wrap text-vx-ink-2"><span className="font-semibold">Before: </span>{change.before}</dd>
              <dd className="mt-1 whitespace-pre-wrap text-vx-ink"><span className="font-semibold">After: </span>{change.after}</dd>
            </div>)}
            {row.description.note && <div><dt className="sr-only">About this change</dt><dd className="text-vx-ink-2">{row.description.note}</dd></div>}
          </dl>
        </details>}
      </li>)}
    </ol>
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className={`${button} bg-vx-accent !text-vx-accent-fg`} disabled={busy || stale || !!selectedError || !selected} onClick={() => onApply(false)}>{copy.applySelected}</button>
      <button type="button" className={button} disabled={busy || stale || !!editedError} onClick={() => onApply(true)}>{copy.applyAll}</button>
      <button type="button" className={button} disabled={busy || !selected} onClick={() => onReject(false)}>{copy.rejectSelected}</button>
      <button type="button" className={button} disabled={busy} onClick={() => onReject(true)}>{copy.rejectAll}</button>
      <button type="button" className={button} disabled={busy} onClick={onRefine}>Revise request</button>
    </div>
  </div>;
}
