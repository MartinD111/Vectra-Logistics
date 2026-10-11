'use client';

import type { WorkspaceKind } from '../../lib/api/tenantWorkspace.api';

/** Decorative per-kind illustration. Token utility classes only; accents resolve from the tile's data-ws. */
export function LaunchThumbnail({ kind }: { kind: WorkspaceKind }) {
  return (
    <div
      aria-hidden="true"
      data-thumb={kind}
      className="relative h-[176px] w-full overflow-hidden rounded-vx-lg border border-vx-line bg-vx-surface-2"
    >
      {kind === 'dispatcher' && <DispatcherArt />}
      {kind === 'spedition' && <SpeditionArt />}
      {kind === 'delivery' && <DeliveryArt />}
    </div>
  );
}

function DispatcherArt() {
  return (
    <>
      <svg viewBox="0 0 320 176" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
        <polyline
          points="24,128 92,86 150,104 214,52 292,70"
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-vx-line-strong"
        />
        <circle cx="24" cy="128" r="6" className="fill-vx-accent" />
        <circle cx="92" cy="86" r="5" className="fill-vx-accent" />
        <circle cx="214" cy="52" r="5" className="fill-vx-accent" />
        <circle cx="292" cy="70" r="6" className="fill-vx-accent" />
      </svg>
      <span className="absolute left-[46%] top-[56%] h-3 w-3 rounded-vx-full bg-vx-risk-r-dot" />
      <span className="absolute bottom-3 left-3 h-6 w-24 rounded-vx-sm border border-vx-line-strong bg-vx-surface" />
    </>
  );
}

function SpeditionArt() {
  return (
    <div className="absolute inset-3 flex gap-2">
      {[3, 2, 1].map((cards, col) => (
        <div key={col} className="flex flex-1 flex-col gap-2 rounded-vx-md border border-vx-line bg-vx-surface p-2">
          <span className="h-2 w-8 rounded-vx-sm bg-vx-line-strong" />
          {Array.from({ length: cards }, (_, i) => (
            <span
              key={i}
              className={i === 0 ? 'h-9 rounded-vx-sm bg-vx-accent-soft' : 'h-9 rounded-vx-sm border border-vx-line-strong bg-vx-surface'}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function DeliveryArt() {
  return (
    <div className="absolute inset-3 flex flex-col justify-center gap-3">
      {[70, 45, 85].map((width, lane) => (
        <div key={lane} className="flex items-center gap-2">
          <span className="h-5 w-5 shrink-0 rounded-vx-full bg-vx-accent" />
          <div className="relative h-5 flex-1 rounded-vx-sm border border-vx-line-strong bg-vx-surface">
            <span className="absolute inset-y-0 left-0 rounded-vx-sm bg-vx-accent-soft" style={{ width: `${width}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
