'use client';

import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from './cn';
import { nextEnabledIndex, typeaheadIndex } from './a11y/listNav';
import type { VxWorkspaceKind } from './VxOverlayShell';

export interface VxMenuItemEntry {
  type: 'item';
  id: string;
  label: string;
  icon?: ReactNode;
  description?: string;
  badge?: ReactNode;
  trailing?: ReactNode;
  variant?: 'item' | 'radio' | 'checkbox';
  checked?: boolean;
  disabled?: boolean;
  external?: boolean;
  href?: string;
  keepOpen?: boolean;
  content?: ReactNode;
  workspaceKind?: VxWorkspaceKind;
  onSelect?: () => void;
}

export type VxMenuEntry =
  | VxMenuItemEntry
  | { type: 'separator'; id: string }
  | { type: 'heading'; id: string; label: string };

export interface VxMenuProps {
  trigger: ReactElement;
  /** Accessible name of the menu panel. */
  label: string;
  entries: VxMenuEntry[];
  /** Non-interactive content rendered above the entries (identity block). */
  header?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'end';
  /** Width classes are supplied by the caller. */
  panelClassName?: string;
  className?: string;
}

const ALIGN_CLASS: Record<'start' | 'end', string> = {
  start: 'left-0',
  end: 'right-0',
};

const ROW_CLASS =
  'flex w-full min-h-[40px] items-center gap-3 rounded-vx-md px-3 py-2 text-left text-vx-body text-vx-ink hover:bg-vx-surface-2 focus:bg-vx-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent';

function roleFor(variant: VxMenuItemEntry['variant']): 'menuitem' | 'menuitemradio' | 'menuitemcheckbox' {
  if (variant === 'radio') return 'menuitemradio';
  if (variant === 'checkbox') return 'menuitemcheckbox';
  return 'menuitem';
}

interface TriggerProps {
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Non-modal menu-button popover. Rendered inline (not portaled, no overlay behavior) so the panel
 * inherits data-ws from the shell root and the page stays interactive.
 */
export function VxMenu({
  trigger,
  label,
  entries,
  header,
  open,
  defaultOpen = false,
  onOpenChange,
  align = 'start',
  panelClassName,
  className,
}: VxMenuProps) {
  const panelId = useId();
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const isOpen = open ?? innerOpen;

  const items = useMemo(
    () => entries.filter((entry): entry is VxMenuItemEntry => entry.type === 'item'),
    [entries],
  );
  const firstEnabled = useMemo(() => {
    const checked = items.findIndex((item) => item.variant === 'radio' && item.checked && !item.disabled);
    if (checked >= 0) return checked;
    return items.findIndex((item) => !item.disabled);
  }, [items]);
  const [active, setActive] = useState(firstEnabled);

  const setOpen = useCallback(
    (next: boolean) => {
      if (open === undefined) setInnerOpen(next);
      onOpenChange?.(next);
    },
    [open, onOpenChange],
  );

  const focusTrigger = useCallback(() => {
    const el = wrapperRef.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    el?.focus();
  }, []);

  const close = useCallback(
    (returnFocus: boolean) => {
      setOpen(false);
      if (returnFocus) focusTrigger();
    },
    [setOpen, focusTrigger],
  );

  // On open, focus the checked radio or the first enabled item.
  useEffect(() => {
    if (!isOpen) return;
    setActive(firstEnabled);
    if (firstEnabled >= 0) itemRefs.current[firstEnabled]?.focus();
  }, [isOpen, firstEnabled]);

  // Outside mousedown closes; the listener exists only while open.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onDown = (event: globalThis.MouseEvent) => {
      const wrapper = wrapperRef.current;
      if (wrapper && event.target instanceof Node && !wrapper.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [isOpen, setOpen]);

  const focusItem = (index: number) => {
    setActive(index);
    itemRefs.current[index]?.focus();
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab') {
      close(false);
      return;
    }
    const current = Math.max(0, itemRefs.current.findIndex((el) => el === document.activeElement));
    const target = nextEnabledIndex(items.length, current, event.key, (i) => Boolean(items[i]?.disabled));
    if (target !== null) {
      event.preventDefault();
      focusItem(target);
      return;
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      const disabled = new Set<number>();
      items.forEach((item, i) => {
        if (item.disabled) disabled.add(i);
      });
      const found = typeaheadIndex(items.map((item) => item.label), current, event.key, disabled);
      if (found !== null) {
        event.preventDefault();
        focusItem(found);
      }
    }
  };

  const select = (item: VxMenuItemEntry) => {
    if (item.disabled) return;
    item.onSelect?.();
    if (!item.keepOpen) close(true);
  };

  const own = trigger.props as TriggerProps;
  const clonedTrigger = cloneElement(trigger as ReactElement<Record<string, unknown>>, {
    onClick: (event: MouseEvent<HTMLElement>) => {
      own.onClick?.(event);
      setOpen(!isOpen);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      own.onKeyDown?.(event);
      if (event.key === 'ArrowDown' && !isOpen) {
        event.preventDefault();
        setOpen(true);
      }
    },
    'aria-haspopup': 'menu',
    'aria-expanded': isOpen,
    'aria-controls': isOpen ? panelId : undefined,
  });

  let itemIndex = -1;

  return (
    <span ref={wrapperRef} className={cn('relative inline-flex', className)}>
      {clonedTrigger}
      {isOpen ? (
        <div
          id={panelId}
          role="menu"
          aria-label={label}
          onKeyDown={onPanelKeyDown}
          className={cn(
            'absolute z-40 mt-2 top-full bg-vx-surface border border-vx-line rounded-vx-lg shadow-vx-2 animate-vx-scale-in p-2',
            ALIGN_CLASS[align],
            panelClassName,
          )}
        >
          {header ? <div className="px-3 py-2">{header}</div> : null}
          {entries.map((entry) => {
            if (entry.type === 'separator') {
              return <div key={entry.id} role="separator" className="my-2 h-px bg-vx-line" />;
            }
            if (entry.type === 'heading') {
              return (
                <div key={entry.id} className="px-3 py-2 text-vx-label font-semibold text-vx-ink-2">
                  {entry.label}
                </div>
              );
            }
            itemIndex += 1;
            const index = itemIndex;
            const role = roleFor(entry.variant);
            const checkable = role !== 'menuitem';
            const body = entry.content ?? (
              <>
                {entry.icon ? <span aria-hidden="true" className="shrink-0 text-vx-ink-2">{entry.icon}</span> : null}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{entry.label}</span>
                  {entry.description ? (
                    <span className="truncate text-vx-label text-vx-ink-2">{entry.description}</span>
                  ) : null}
                </span>
                {entry.badge ? <span className="shrink-0">{entry.badge}</span> : null}
              </>
            );
            const common = {
              role,
              tabIndex: index === active ? 0 : -1,
              'aria-checked': checkable ? Boolean(entry.checked) : undefined,
              'aria-disabled': entry.disabled ? true : undefined,
              'data-ws': entry.workspaceKind,
              className: cn(ROW_CLASS, entry.disabled && 'opacity-50 cursor-not-allowed'),
              ref: (el: HTMLElement | null) => {
                itemRefs.current[index] = el;
              },
            };
            const inner = (
              <>
                {body}
                {entry.trailing ? <span className="shrink-0">{entry.trailing}</span> : null}
              </>
            );
            if (entry.href && entry.external) {
              return (
                <a
                  key={entry.id}
                  {...common}
                  href={entry.disabled ? undefined : entry.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => select(entry)}
                >
                  {inner}
                </a>
              );
            }
            return (
              <button key={entry.id} type="button" {...common} onClick={() => select(entry)}>
                {inner}
              </button>
            );
          })}
        </div>
      ) : null}
    </span>
  );
}
