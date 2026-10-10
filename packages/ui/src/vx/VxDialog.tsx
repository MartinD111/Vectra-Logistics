'use client';

import { X } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { assertSpecificLabel } from './guards';
import { useOverlayBehavior } from './useOverlayBehavior';
import { VxButton } from './VxButton';
import { VxIconButton } from './VxIconButton';
import { VxOverlayShell } from './VxOverlayShell';

export type VxDialogVariant = 'default' | 'destructive';
export type VxDialogSize = 'md' | 'lg';

export interface VxDialogProps {
  open: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
  /** Required and specific ("Delete client?"). Generic titles throw outside production. */
  title: string;
  /** Required verb-noun label ("Delete client", "Save changes"). No default on purpose. */
  confirmLabel: string;
  /** Required contextual non-destructive label ("Keep client", "Keep editing"). No default on purpose. */
  dismissLabel: string;
  variant?: VxDialogVariant;
  size?: VxDialogSize;
  confirmLoading?: boolean;
  children: ReactNode;
  /** Test and gallery seam: renders in place without the portal. */
  renderInline?: boolean;
}

const SIZE_CLASS: Record<VxDialogSize, string> = {
  md: 'max-w-md',
  lg: 'max-w-2xl',
};

/** Destructive dialogs start on the safe (dismiss) button so Enter or Space can not delete by accident. */
export function initialFocusTarget(variant: VxDialogVariant): 'dismiss' | 'first' {
  return variant === 'destructive' ? 'dismiss' : 'first';
}

function DialogPanel({
  onConfirm,
  onDismiss,
  title,
  confirmLabel,
  dismissLabel,
  variant,
  size,
  confirmLoading,
  children,
}: Required<Omit<VxDialogProps, 'open' | 'renderInline'>>) {
  const { t } = useT();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const dismissRef = useRef<HTMLButtonElement>(null);
  useOverlayBehavior({
    open: true,
    onClose: onDismiss,
    panelRef,
    initialFocusRef: initialFocusTarget(variant) === 'dismiss' ? dismissRef : undefined,
  });
  return (
    <div className="fixed inset-0 flex items-center justify-center p-4 pointer-events-none">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'pointer-events-auto w-full bg-vx-surface border border-vx-line rounded-vx-lg shadow-vx-2 animate-vx-scale-in',
          SIZE_CLASS[size],
        )}
      >
        <div className="flex items-center justify-between gap-3 px-6 py-4">
          <h2 id={titleId} className="text-vx-heading font-semibold text-vx-ink">{title}</h2>
          <VxIconButton aria-label={t('common.action.closeDialog')} icon={<X size={16} strokeWidth={1.75} />} onClick={onDismiss} />
        </div>
        <div className="px-6 pb-4 text-vx-body text-vx-ink-2">{children}</div>
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-vx-line">
          <VxButton ref={dismissRef} variant="secondary" onClick={onDismiss}>{dismissLabel}</VxButton>
          <VxButton variant={variant === 'destructive' ? 'danger' : 'primary'} loading={confirmLoading} onClick={onConfirm}>{confirmLabel}</VxButton>
        </div>
      </div>
    </div>
  );
}

/**
 * Confirmation dialog. confirmLabel, dismissLabel and title are required with no defaults so every
 * dialog names its action. Escape and scrim click dismiss; only the confirm button confirms.
 */
export function VxDialog({
  open,
  onConfirm,
  onDismiss,
  title,
  confirmLabel,
  dismissLabel,
  variant = 'default',
  size = 'md',
  confirmLoading = false,
  children,
  renderInline,
}: VxDialogProps) {
  assertSpecificLabel(confirmLabel, dismissLabel);
  assertSpecificLabel(dismissLabel, confirmLabel);
  assertSpecificLabel(title);
  return (
    <VxOverlayShell open={open} onClose={onDismiss} renderInline={renderInline}>
      <DialogPanel
        onConfirm={onConfirm}
        onDismiss={onDismiss}
        title={title}
        confirmLabel={confirmLabel}
        dismissLabel={dismissLabel}
        variant={variant}
        size={size}
        confirmLoading={confirmLoading}
      >
        {children}
      </DialogPanel>
    </VxOverlayShell>
  );
}
