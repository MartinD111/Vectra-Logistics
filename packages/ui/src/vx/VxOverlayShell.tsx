'use client';

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';

export type VxWorkspaceKind = 'dispatcher' | 'spedition' | 'delivery';

export interface VxOverlayShellProps {
  open: boolean;
  onClose: () => void;
  /** Kept for API symmetry with the behavior hook; the panel component owns the ref. */
  panelRef?: RefObject<HTMLElement>;
  initialFocusRef?: RefObject<HTMLElement>;
  scrimDismiss?: boolean;
  /** Test and gallery seam: renders in place, without the portal or the mounted gate. */
  renderInline?: boolean;
  scrimClassName?: string;
  /** Carried as data-ws on the portal wrapper so the workspace accent applies outside the shell root. */
  workspaceKind?: VxWorkspaceKind;
  children: ReactNode;
}

/**
 * Portal + scrim container. The portal renders only after mount so the server and first client
 * render agree (hydration-safe). Behavior (focus, Escape, scroll lock, inert) lives in
 * useOverlayBehavior, called from the panel component rendered as children.
 */
export function VxOverlayShell({ open, onClose, scrimDismiss = true, renderInline = false, scrimClassName, workspaceKind, children }: VxOverlayShellProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!open) return null;
  if (!renderInline && !mounted) return null;

  const content = (
    <div className="fixed inset-0 z-50" data-ws={workspaceKind}>
      <div
        aria-hidden="true"
        className={cn('fixed inset-0 bg-vx-scrim animate-vx-fade-in', scrimClassName)}
        onClick={scrimDismiss ? onClose : undefined}
      />
      {children}
    </div>
  );
  return renderInline ? content : createPortal(content, document.body);
}
