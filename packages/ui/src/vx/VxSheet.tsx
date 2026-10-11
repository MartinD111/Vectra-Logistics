'use client';

import { useId, useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { useOverlayBehavior } from './useOverlayBehavior';
import { VxOverlayShell, type VxWorkspaceKind } from './VxOverlayShell';

export interface VxSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  workspaceKind?: VxWorkspaceKind;
  dismissOnScrim?: boolean;
  children: ReactNode;
  /** Test and gallery seam: renders in place without the portal. */
  renderInline?: boolean;
  className?: string;
}

function SheetPanel({ onClose, title, children, className }: Pick<VxSheetProps, 'onClose' | 'title' | 'children' | 'className'>) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayBehavior({ open: true, onClose, panelRef });
  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={cn(
        'fixed inset-x-0 bottom-0 w-full max-h-[85vh] flex flex-col bg-vx-surface border-t border-vx-line rounded-t-vx-xl shadow-vx-2 animate-vx-sheet-up',
        className,
      )}
    >
      <span aria-hidden="true" className="mx-auto mt-2 h-1 w-8 shrink-0 rounded-vx-full bg-vx-line-strong" />
      <h2 id={titleId} className="px-4 pt-3 pb-2 text-vx-heading font-semibold text-vx-ink">{title}</h2>
      <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
    </div>
  );
}

/** Modal bottom sheet (mobile More sheet). Esc and scrim close it; behavior comes from useOverlayBehavior. */
export function VxSheet({ open, onClose, title, workspaceKind, dismissOnScrim = true, children, renderInline, className }: VxSheetProps) {
  return (
    <VxOverlayShell open={open} onClose={onClose} scrimDismiss={dismissOnScrim} renderInline={renderInline} workspaceKind={workspaceKind}>
      <SheetPanel onClose={onClose} title={title} className={className}>
        {children}
      </SheetPanel>
    </VxOverlayShell>
  );
}
