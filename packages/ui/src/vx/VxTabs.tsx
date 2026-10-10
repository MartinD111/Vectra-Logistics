'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { nextTabIndex } from './a11y/roving';
import { cn } from './cn';
import { FOCUS_RING, TOUCH_TARGET } from './styles';

export interface VxTabItem {
  id: string;
  label: string;
  panel?: ReactNode;
  disabled?: boolean;
}

export type VxTabsVariant = 'underline' | 'segmented';

export interface VxTabsProps {
  tabs: VxTabItem[];
  value: string;
  onValueChange: (id: string) => void;
  variant?: VxTabsVariant;
  'aria-label': string;
  idBase?: string;
  className?: string;
}

const LIST_CLASS: Record<VxTabsVariant, string> = {
  underline: 'flex border-b border-vx-line',
  segmented: 'inline-flex rounded-vx-md bg-vx-surface-2 p-1',
};

const TAB_BASE: Record<VxTabsVariant, string> = {
  underline: 'px-3 h-9',
  segmented: 'px-3 h-7',
};

const TAB_STATE: Record<VxTabsVariant, Record<'selected' | 'idle', string>> = {
  underline: {
    selected: 'border-b-2 border-vx-accent text-vx-ink',
    idle: 'border-b-2 border-transparent text-vx-ink-2',
  },
  segmented: {
    selected: 'bg-vx-surface text-vx-ink shadow-vx-1 rounded-vx-sm',
    idle: 'text-vx-ink-2 rounded-vx-sm',
  },
};

/**
 * Next enabled tab for a key press: repeats nextTabIndex until it lands on an enabled tab (at most
 * disabled.length steps). Home/End target the first/last enabled tab. Returns null when no move applies.
 */
export function resolveTabTarget(disabled: boolean[], current: number, key: string): number | null {
  const count = disabled.length;
  if (count === 0) return null;
  const first = nextTabIndex(count, current, key);
  if (first === null) return null;
  if (!disabled[first]) return first;
  const step = key === 'End' ? 'ArrowLeft' : key === 'ArrowLeft' ? 'ArrowLeft' : 'ArrowRight';
  let index = first;
  for (let i = 0; i < count; i += 1) {
    const next = nextTabIndex(count, index, step);
    if (next === null) return null;
    index = next;
    if (!disabled[index]) return index;
  }
  return null;
}

export function VxTabs({ tabs, value, onValueChange, variant = 'underline', 'aria-label': ariaLabel, idBase, className }: VxTabsProps) {
  const generated = useId();
  const base = idBase ?? generated;
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabId = (id: string): string => base + '-tab-' + id;
  const panelId = (id: string): string => base + '-panel-' + id;
  const selectedIndex = Math.max(0, tabs.findIndex((tab) => tab.id === value));

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const target = resolveTabTarget(tabs.map((tab) => Boolean(tab.disabled)), selectedIndex, event.key);
    if (target === null) return;
    event.preventDefault();
    refs.current[target]?.focus();
    onValueChange(tabs[target].id);
  }

  return (
    <div className={className}>
      <div role="tablist" aria-orientation="horizontal" aria-label={ariaLabel} onKeyDown={onKeyDown} className={LIST_CLASS[variant]}>
        {tabs.map((tab, index) => {
          const selected = index === selectedIndex;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={tabId(tab.id)}
              aria-selected={selected}
              aria-controls={tab.panel !== undefined ? panelId(tab.id) : undefined}
              tabIndex={selected ? 0 : -1}
              disabled={tab.disabled}
              onClick={() => onValueChange(tab.id)}
              className={cn(
                'inline-flex items-center text-vx-body font-semibold',
                TAB_BASE[variant],
                TAB_STATE[variant][selected ? 'selected' : 'idle'],
                FOCUS_RING,
                TOUCH_TARGET,
                tab.disabled && 'opacity-50 cursor-not-allowed',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab, index) =>
        tab.panel !== undefined ? (
          <div
            key={tab.id}
            role="tabpanel"
            id={panelId(tab.id)}
            aria-labelledby={tabId(tab.id)}
            tabIndex={0}
            hidden={index !== selectedIndex}
          >
            {index === selectedIndex ? tab.panel : null}
          </div>
        ) : null,
      )}
    </div>
  );
}
