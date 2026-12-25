'use client';

import { X } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { useOverlayBehavior } from './useOverlayBehavior';
import { VxIconButton } from './VxIconButton';
import { VxOverlayShell } from './VxOverlayShell';

export type VxDrawerWidth = 'sm' | 'md' | 'lg';

export interface VxDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: VxDrawerWidth;
  dismissOnScrim?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  /** Test and gallery seam: renders in place without the portal. */
  renderInline?: boolean;
  className?: string;
}

const WIDTH_CLASS: Record<VxDrawerWidth, string> = {
  sm: 'sm:w-[400px]',
  md: 'sm:w-[520px]',
  lg: 'sm:w-[720px]',
};

function DrawerPanel({ onClose, title, width, footer, children, className }: Required<Pick<VxDrawerProps, 'onClose' | 'title' | 'width'>> & Pick<VxDrawerProps, 'footer' | 'children' | 'className'>) {
  const { t } = useT();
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
        'fixed inset-y-0 right-0 w-full flex flex-col bg-vx-surface border-l border-vx-line shadow-vx-2 animate-vx-slide-in-right',
        WIDTH_CLASS[width],
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-vx-line">
        <h2 id={titleId} className="text-vx-heading font-semibold text-vx-ink">{title}</h2>
        <VxIconButton tooltip={false} className="shrink-0" aria-label={t('common.action.closePanel')} icon={<X size={16} strokeWidth={1.75} />} onClick={onClose} />
      </div>
      <div className="flex-1 overflow-y-auto p-6">{children}</div>
      {footer ? <div className="border-t border-vx-line px-6 py-4">{footer}</div> : null}
    </div>
  );
}

/** Right-side modal panel (CRM risk drawer, load detail). Behavior comes from useOverlayBehavior. */
export function VxDrawer({ open, onClose, title, width = 'md', dismissOnScrim = true, footer, children, renderInline, className }: VxDrawerProps) {
  return (
    <VxOverlayShell open={open} onClose={onClose} scrimDismiss={dismissOnScrim} renderInline={renderInline}>
      <DrawerPanel onClose={onClose} title={title} width={width} footer={footer} className={className}>
        {children}
      </DrawerPanel>
    </VxOverlayShell>
  );
}
