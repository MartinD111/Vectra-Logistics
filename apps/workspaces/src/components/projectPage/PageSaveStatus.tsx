'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import type { SaveState } from '@/lib/projectPage/saveQueue';

interface Props {
  state: SaveState;
  recovered: boolean;
  recoveryWarning: boolean;
  errorMessage: string | null;
  onSave: () => void;
}

/** Keep the same action mounted across retry, progress and acknowledgement. */
export function PageSaveStatus({ state, recovered, recoveryWarning, errorMessage, onSave }: Props) {
  const dirty = recovered || state.revision > state.savedRevision;
  const saving = state.status === 'saving';
  const canSave = dirty && !saving;
  const status = saving ? 'Saving changes…' : state.status === 'error' ? 'Unsaved changes'
    : recovered ? 'Review recovered changes' : dirty ? 'Unsaved changes'
    : state.status === 'saved' ? 'All changes saved' : 'No unsaved changes';

  return <section aria-label="Page saving" className="mb-5 min-w-0 rounded-vx-lg border border-vx-line bg-vx-surface p-3 text-vx-ink [overflow-wrap:anywhere] sm:p-4">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <p role="status" aria-live="polite" aria-atomic="true" className="flex min-w-0 items-center gap-2 text-vx-label">
        {saving && <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" />}
        {!dirty && state.status === 'saved' && <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-vx-risk-g-fg" />}
        <span>{status}</span>
      </p>
      <button type="button" aria-disabled={!canSave} aria-keyshortcuts="Control+s Meta+s"
        onClick={() => { if (canSave) onSave(); }}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md bg-vx-accent px-4 py-2 text-vx-label font-semibold text-vx-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent focus-visible:ring-offset-2 aria-disabled:opacity-50">
        {saving ? 'Saving…' : state.status === 'error' ? 'Retry save' : 'Save now'}
      </button>
    </div>
    {state.status === 'error' && <div role="alert" className="mt-3 text-vx-label text-vx-risk-r-fg">
      <p>Changes could not be saved. Your latest draft is still here. Choose Retry save.</p>
      {errorMessage && <details className="mt-1 min-w-0">
        <summary className="flex min-h-[44px] cursor-pointer items-center rounded-vx-md font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">Save error details</summary>
        <p className="mt-1 whitespace-pre-wrap">{errorMessage}</p>
      </details>}
    </div>}
    {recovered && <p className="mt-3 text-vx-label text-vx-ink-2">Recovered unsaved changes in this tab. Review the page, then choose Save now. Further edits will autosave.</p>}
    {recoveryWarning && dirty && <p role="alert" className="mt-3 text-vx-label text-vx-risk-a-fg">Browser recovery storage is unavailable. Keep this tab open until saving succeeds. Unsaved changes may not survive a refresh.</p>}
    <p className="mt-2 text-vx-label text-vx-ink-2">Ctrl/⌘ + S saves this page.</p>
  </section>;
}
