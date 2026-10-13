'use client';

// Notion-style page header: cover image (gradient presets or pasted URL, with
// vertical reposition), emoji icon picker, inline-editable title, and a small
// settings menu (full width). The parent owns persistence: metadata and canvas
// changes share one serialized save queue.

import { useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon, Smile, MoreHorizontal, Trash2, Move, Check, X,
} from 'lucide-react';
import type { ProjectPage } from '@/lib/api/projects.api';
import { parseHeaderSettings } from '@/lib/projectPage/blocks';

export type PageHeaderUpdate = Partial<{
  title: string;
  icon: string | null;
  cover_image_url: string | null;
  header_settings: Record<string, unknown>;
}>;

/** Preset covers stored as "gradient:<name>" tokens in cover_image_url. */
const COVER_PRESETS: Record<string, string> = {
  aurora: 'linear-gradient(120deg, #34d399 0%, #38bdf8 50%, #818cf8 100%)',
  sunset: 'linear-gradient(120deg, #f97316 0%, #f43f5e 60%, #a855f7 100%)',
  ocean: 'linear-gradient(120deg, #0ea5e9 0%, #2563eb 60%, #1e3a8a 100%)',
  forest: 'linear-gradient(120deg, #16a34a 0%, #065f46 70%, #022c22 100%)',
  dusk: 'linear-gradient(120deg, #475569 0%, #6366f1 60%, #0f172a 100%)',
  ember: 'linear-gradient(120deg, #fbbf24 0%, #ea580c 55%, #7c2d12 100%)',
  blossom: 'linear-gradient(120deg, #f9a8d4 0%, #e879f9 55%, #7c3aed 100%)',
  graphite: 'linear-gradient(120deg, #334155 0%, #1e293b 60%, #020617 100%)',
};

const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Work', emojis: ['📋', '📊', '📈', '📉', '🗂️', '📁', '🗓️', '📌', '📎', '✅', '📝', '💼', '🗃️', '🧾', '📇', '🔖'] },
  { label: 'Logistics', emojis: ['🚚', '🚛', '🚢', '⚓', '🚆', '🚂', '📦', '🏗️', '🏭', '🛳️', '✈️', '🛰️', '🗺️', '🧭', '⛽', '🛣️'] },
  { label: 'Ideas', emojis: ['💡', '🎯', '🚀', '⭐', '🔥', '⚡', '🧠', '🔍', '🔧', '🛠️', '⚙️', '🧪', '🎨', '🏆', '📣', '💬'] },
  { label: 'Misc', emojis: ['🏠', '🌍', '☀️', '🌙', '🌈', '🍀', '🎉', '❤️', '💰', '⏰', '🔒', '🔑', '📞', '✉️', '🧊', '🌊'] },
];

export function PageHeader({
  page, onUpdate,
}: { page: ProjectPage; onUpdate: (data: PageHeaderUpdate) => void }) {
  const settings = parseHeaderSettings(page.header_settings);
  const [coverMenu, setCoverMenu] = useState(false);
  const [iconMenu, setIconMenu] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [repositioning, setRepositioning] = useState(false);
  const [posDraft, setPosDraft] = useState(settings.cover_position);
  const dragState = useRef<{ startY: number; startPos: number } | null>(null);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);

  const cover = page.cover_image_url;
  const isGradient = !!cover?.startsWith('gradient:');
  const gradientCss = isGradient ? COVER_PRESETS[cover!.slice('gradient:'.length)] : undefined;

  const closeMenus = () => { setCoverMenu(false); setIconMenu(false); setMoreMenu(false); };
  const closePanel = () => {
    closeMenus();
    requestAnimationFrame(() => panelTrigger.current?.focus());
  };
  const openPanel = (panel: 'cover' | 'icon' | 'layout', trigger: HTMLButtonElement) => {
    panelTrigger.current = trigger;
    closeMenus();
    if (panel === 'cover') setCoverMenu(true);
    else if (panel === 'icon') setIconMenu(true);
    else setMoreMenu(true);
  };

  return (
    <div className="relative group/header mb-6">
      {/* ── Cover ── */}
      {cover ? (
        <div
          className={`workspace-project-cover relative h-28 sm:h-32 -mx-4 lg:-mx-8 rounded-xl overflow-hidden ${repositioning ? 'cursor-ns-resize select-none' : ''}`}
          style={
            gradientCss
              ? { background: gradientCss }
              : {
                  backgroundImage: `url(${cover})`,
                  backgroundSize: 'cover',
                  backgroundPositionY: `${repositioning ? posDraft : settings.cover_position}%`,
                }
          }
          onMouseDown={(e) => {
            if (!repositioning || gradientCss) return;
            dragState.current = { startY: e.clientY, startPos: posDraft };
          }}
          onMouseMove={(e) => {
            if (!repositioning || !dragState.current) return;
            const coverHeight = e.currentTarget.getBoundingClientRect().height || 128;
            const delta = ((e.clientY - dragState.current.startY) / coverHeight) * 100;
            setPosDraft(Math.min(100, Math.max(0, dragState.current.startPos - delta)));
          }}
          onMouseUp={() => { dragState.current = null; }}
          onMouseLeave={() => { dragState.current = null; }}
        >
          <div className="absolute top-3 right-4 flex flex-wrap justify-end gap-1.5">
            {repositioning ? (
              <>
                <span className="self-center text-sm font-semibold text-white/90 bg-black/40 rounded-md px-2 py-1">Drag to reposition</span>
                <HeaderChip label="Save cover position" onClick={() => { setRepositioning(false); onUpdate({ header_settings: { ...page.header_settings, cover_position: Math.round(posDraft) } }); }}>
                  <Check className="w-3.5 h-3.5" /> Save
                </HeaderChip>
                <HeaderChip label="Cancel cover repositioning" onClick={() => { setRepositioning(false); setPosDraft(settings.cover_position); }}>
                  <X className="w-3.5 h-3.5" /> Cancel
                </HeaderChip>
              </>
            ) : (
              <>
                <HeaderChip label="Change cover" expanded={coverMenu} controls="header-cover-panel" onClick={(trigger) => openPanel('cover', trigger)}>
                  <ImageIcon className="w-3.5 h-3.5" /> Change
                </HeaderChip>
                {!isGradient && (
                  <HeaderChip label="Reposition cover" onClick={() => { closeMenus(); setPosDraft(settings.cover_position); setRepositioning(true); }}>
                    <Move className="w-3.5 h-3.5" /> Reposition
                  </HeaderChip>
                )}
                <HeaderChip label="Remove cover" onClick={() => onUpdate({ cover_image_url: null })}>
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </HeaderChip>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* ── Icon + ghost actions ── */}
      <div className={cover ? '-mt-7 relative z-10' : 'pt-2'}>
        {page.icon ? (
          <button
            onClick={(event) => openPanel('icon', event.currentTarget)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-5xl leading-none hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-slate-800"
            aria-label="Change page icon"
            aria-expanded={iconMenu}
            aria-controls="header-icon-panel"
          >
            {page.icon}
          </button>
        ) : null}

        <div className={`mt-2 flex flex-wrap items-center gap-2 ${page.icon || cover ? '' : ''}`}>
          {!page.icon && (
            <GhostButton label="Add page icon" expanded={iconMenu} controls="header-icon-panel" onClick={(trigger) => openPanel('icon', trigger)}>
              <Smile className="w-3.5 h-3.5" /> Add icon
            </GhostButton>
          )}
          {!cover && (
            <GhostButton label="Add cover" expanded={coverMenu} controls="header-cover-panel" onClick={(trigger) => openPanel('cover', trigger)}>
              <ImageIcon className="w-3.5 h-3.5" /> Add cover
            </GhostButton>
          )}
          <GhostButton label="Page layout settings" expanded={moreMenu} controls="header-layout-panel" onClick={(trigger) => openPanel('layout', trigger)}>
            <MoreHorizontal className="w-3.5 h-3.5" />
          </GhostButton>
        </div>

        {/* ── Title ── */}
        <EditableTitle title={page.title} onCommit={(title) => onUpdate({ title })} />
      </div>

      {/* Inline panels keep header editing in the document flow. */}
      {coverMenu && (
        <InlinePanel id="header-cover-panel" label="Cover options" onClose={closePanel}>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">Gradients</p>
          <div className="grid grid-cols-4 gap-2 mb-3">
            {Object.entries(COVER_PRESETS).map(([name, css]) => (
              <button type="button" key={name} aria-label={`Use ${name} cover`}
                onClick={() => { onUpdate({ cover_image_url: `gradient:${name}` }); setCoverMenu(false); }}
                className="min-h-[44px] rounded-lg border border-gray-200 dark:border-slate-700 hover:ring-2 hover:ring-primary-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                style={{ background: css }} />
            ))}
          </div>
          <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">Image URL
          <div className="flex gap-1.5">
            <input value={urlDraft} onChange={(e) => setUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && urlDraft.trim()) { onUpdate({ cover_image_url: urlDraft.trim() }); setUrlDraft(''); setCoverMenu(false); }
              }}
              placeholder="https://…"
              className="saas-input mt-2 min-h-[44px] flex-1 !py-1.5 text-sm" />
            <button type="button"
              onClick={() => { if (urlDraft.trim()) { onUpdate({ cover_image_url: urlDraft.trim() }); setUrlDraft(''); setCoverMenu(false); } }}
              className="mt-2 min-h-[44px] rounded-lg bg-primary-600 px-3 text-sm font-semibold text-white hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
              Set
            </button>
          </div>
          </label>
        </InlinePanel>
      )}

      {iconMenu && (
        <InlinePanel id="header-icon-panel" label="Page icon options" onClose={closePanel}>
          {EMOJI_GROUPS.map((g) => (
            <div key={g.label} className="mb-2">
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">{g.label}</p>
              <div className="grid grid-cols-8 gap-0.5">
                {g.emojis.map((e) => (
                  <button type="button" key={e} aria-label={`Use ${e} as page icon`} onClick={() => { onUpdate({ icon: e }); setIconMenu(false); }}
                    className="min-h-[44px] min-w-[44px] rounded-lg text-lg hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-slate-800 flex items-center justify-center">
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {page.icon && (
            <button type="button" onClick={() => { onUpdate({ icon: null }); setIconMenu(false); }}
              className="mt-1 min-h-[44px] w-full rounded-lg px-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-red-400 dark:hover:bg-red-900/20">
              Remove icon
            </button>
          )}
        </InlinePanel>
      )}

      {moreMenu && (
        <InlinePanel id="header-layout-panel" label="Page layout settings" onClose={closePanel}>
          <label className="flex min-h-[44px] items-center justify-between gap-3 px-1 py-1 cursor-pointer">
            <span className="text-sm text-gray-700 dark:text-gray-200">Full width</span>
            <input type="checkbox" checked={settings.full_width}
              onChange={(e) => onUpdate({ header_settings: { ...page.header_settings, full_width: e.target.checked } })}
              className="h-5 w-5 accent-primary-600" />
          </label>
        </InlinePanel>
      )}
    </div>
  );
}

function EditableTitle({ title, onCommit }: { title: string; onCommit: (title: string) => void }) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Uncontrolled contentEditable — React must not manage its children (any
  // re-render would reset the DOM mid-typing). Sync only while unfocused.
  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    if ((el.textContent ?? '') !== title) el.textContent = title;
  }, [title]);
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <h1
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      className="workspace-project-title text-3xl font-black tracking-tight text-gray-900 dark:text-white mt-2 focus:outline-none rounded-lg -mx-1 px-1 focus:ring-2 focus:ring-primary-200 dark:focus:ring-primary-900"
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLElement).blur(); } }}
      onBlur={() => {
        const next = (ref.current?.textContent ?? '').trim();
        if (next && next !== title) onCommit(next);
        else if (!next && ref.current) ref.current.textContent = title; // don't allow empty titles
      }}
    />
  );
}

function HeaderChip({ children, label, expanded, controls, onClick }: { children: React.ReactNode; label: string; expanded?: boolean; controls?: string; onClick: (trigger: HTMLButtonElement) => void }) {
  return (
    <button type="button" onClick={(event) => onClick(event.currentTarget)} aria-label={label} aria-expanded={expanded} aria-controls={controls}
      className="inline-flex min-h-[44px] items-center gap-1 rounded-md bg-black/40 px-3 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
      {children}
    </button>
  );
}

function GhostButton({ children, label, expanded, controls, onClick }: { children: React.ReactNode; label: string; expanded?: boolean; controls?: string; onClick: (trigger: HTMLButtonElement) => void }) {
  return (
    <button type="button" onClick={(event) => onClick(event.currentTarget)} aria-label={label} aria-expanded={expanded} aria-controls={controls}
      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-300 dark:hover:bg-slate-800 dark:hover:text-gray-100">
      {children}
    </button>
  );
}

function InlinePanel({ id, label, children, onClose }: { id: string; label: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <section id={id} aria-label={label} className="mt-4 min-w-0 border-y border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800" onKeyDown={(event) => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); onClose(); }
    }}>
      <div className="mb-3 flex justify-end"><button type="button" className="min-h-[44px] rounded px-3 text-sm font-semibold text-gray-600 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-gray-300 dark:hover:bg-slate-900" onClick={onClose}>Close {label}</button></div>
      {children}
    </section>
  );
}
