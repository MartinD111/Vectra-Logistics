'use client';

import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { useT } from '../i18n/VxI18nProvider';
import { cn } from './cn';
import { clampIndex } from './a11y/listNav';
import {
  filterPaletteGroups,
  flattenPaletteGroups,
  type VxPaletteGroup,
} from './paletteModel';
import { useOverlayBehavior } from './useOverlayBehavior';
import { VxKbd } from './VxKbd';
import { VxOverlayShell, type VxWorkspaceKind } from './VxOverlayShell';

export interface VxCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  /** Groups come only from props. Reserved 'loads'/'clients' groups render nothing while empty. */
  groups: VxPaletteGroup[];
  workspaceKind?: VxWorkspaceKind;
  onQueryChange?: (query: string) => void;
  initialQuery?: string;
  /** Test and gallery seam: renders in place without the portal. */
  renderInline?: boolean;
}

interface PanelProps {
  onClose: () => void;
  groups: VxPaletteGroup[];
  onQueryChange?: (query: string) => void;
  initialQuery: string;
}

function PalettePanel({ onClose, groups, onQueryChange, initialQuery }: PanelProps) {
  const { t, tn } = useT();
  const baseId = useId();
  const listId = `${baseId}-list`;
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);

  useOverlayBehavior({ open: true, onClose, panelRef, initialFocusRef: inputRef });

  const visible = useMemo(() => filterPaletteGroups(groups, query), [groups, query]);
  const flat = useMemo(() => flattenPaletteGroups(visible), [visible]);
  const optionId = (index: number) => `${baseId}-opt-${index}`;
  const activeIndex = flat.length === 0 ? -1 : Math.min(active, flat.length - 1);

  useEffect(() => {
    if (activeIndex < 0 || typeof document === 'undefined') return;
    const el = document.getElementById(optionId(activeIndex));
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
    // optionId derives from baseId only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const runItem = (index: number) => {
    const item = flat[index];
    if (!item) return;
    item.run();
    onClose();
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
    setActive(0);
    onQueryChange?.(event.target.value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runItem(activeIndex);
      return;
    }
    const next = clampIndex(flat.length, Math.max(activeIndex, 0), event.key);
    if (next !== null) {
      event.preventDefault();
      setActive(next);
    }
  };

  let flatIndex = -1;

  return (
    <div className="fixed inset-0 flex items-start justify-center pt-[12vh] px-4 pointer-events-none">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('shell.a11y.commandPalette')}
        className="pointer-events-auto w-[92vw] max-w-[640px] flex flex-col overflow-hidden rounded-vx-xl bg-vx-surface border border-vx-line shadow-vx-2 animate-vx-scale-in"
      >
        <div className="flex h-14 items-center gap-3 px-4 border-b border-vx-line">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-vx-ink-2" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
            aria-label={t('shell.palette.inputLabel')}
            placeholder={t('shell.palette.placeholder')}
            value={query}
            onChange={onChange}
            onKeyDown={onKeyDown}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-vx-heading font-normal text-vx-ink placeholder:text-vx-ink-2 focus:outline-none"
          />
          <VxKbd keys="Esc" />
        </div>
        <div id={listId} role="listbox" aria-label={t('shell.a11y.commandPalette')} className="max-h-[420px] overflow-auto p-2">
          {flat.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-vx-body font-semibold text-vx-ink">{t('shell.palette.empty.title', { query: query.trim() })}</p>
              <p className="mt-1 text-vx-body text-vx-ink-2">{t('shell.palette.empty.body')}</p>
            </div>
          ) : (
            visible.map((group) => {
              const labelId = `${baseId}-group-${group.id}`;
              return (
                <div key={group.id} role="group" aria-labelledby={labelId}>
                  <div id={labelId} className="text-vx-label font-semibold text-vx-ink-2 px-3 py-2">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    flatIndex += 1;
                    const index = flatIndex;
                    const isActive = index === activeIndex;
                    return (
                      <div
                        key={item.id}
                        id={optionId(index)}
                        role="option"
                        aria-selected={isActive}
                        onMouseMove={() => setActive(index)}
                        onClick={() => runItem(index)}
                        className={cn(
                          'flex h-10 cursor-pointer items-center gap-3 rounded-vx-md px-3 text-vx-body text-vx-ink',
                          isActive ? 'bg-vx-surface-2 border-l-2 border-vx-accent' : 'border-l-2 border-transparent',
                        )}
                      >
                        {item.icon ? <span aria-hidden="true" className="shrink-0 text-vx-ink-2">{item.icon}</span> : null}
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.hint ? <span className="shrink-0 text-vx-label text-vx-ink-2">{item.hint}</span> : null}
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
        <div className="flex h-10 items-center gap-4 px-4 bg-vx-canvas border-t border-vx-line text-vx-label text-vx-ink-2">
          <span className="inline-flex items-center gap-1">
            <VxKbd keys="↑" />
            <VxKbd keys="↓" />
            {t('shell.palette.footer.navigate')}
          </span>
          <span className="inline-flex items-center gap-1">
            <VxKbd keys="↵" />
            {t('shell.palette.footer.open')}
          </span>
          <span className="inline-flex items-center gap-1">
            <VxKbd keys="Alt+1–9" />
            {t('shell.palette.footer.jump')}
          </span>
        </div>
        <div role="status" aria-live="polite" className="sr-only">
          {tn('shell.palette.results', flat.length)}
        </div>
      </div>
    </div>
  );
}

/** Cmd-K palette. Presentation and keyboard semantics only: no fetching, no global shortcut. */
export function VxCommandPalette({
  open,
  onClose,
  groups,
  workspaceKind,
  onQueryChange,
  initialQuery = '',
  renderInline,
}: VxCommandPaletteProps) {
  return (
    <VxOverlayShell open={open} onClose={onClose} renderInline={renderInline} workspaceKind={workspaceKind}>
      <PalettePanel onClose={onClose} groups={groups} onQueryChange={onQueryChange} initialQuery={initialQuery} />
    </VxOverlayShell>
  );
}
