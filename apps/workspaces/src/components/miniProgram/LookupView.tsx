'use client';

import type { LookupBlock } from '@/lib/miniProgram/blocks';
import { useRuntime } from '@/lib/miniProgram/runtime';

/** Status uses only fresh evaluated rows, so changing either input clears old counts. */
export function LookupView({ block }: { block: LookupBlock }) {
  const rt = useRuntime();
  const rows = rt.result.outputOf[block.id];
  const matched = rows?.filter(row => row[block.statusColumn] === 'matched').length ?? 0;
  return <div className="rounded-vx-md border border-vx-line p-3 text-vx-body text-vx-ink" role="status">
    <p className="font-semibold">{block.label}</p>
    {rows ? <p>{matched} matched · {rows.length - matched} unmatched / empty key</p>
      : <p>{rt.busy ? 'Matching data…' : rt.error ?? 'Load both inputs to match data.'}</p>}
  </div>;
}
