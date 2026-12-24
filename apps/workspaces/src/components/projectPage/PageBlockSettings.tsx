'use client';

// Settings panel for a block on the live canvas. Keyed by `kind`, same pattern
// as miniProgram/BlockSettings.tsx. Blocks with no config (divider, stat-cards,
// calendar, email-campaign) render nothing beyond the span picker, which the
// in-flow canvas settings region renders itself.

import type {
  PageBlock, ChartSource, ChartType,
} from '@/lib/projectPage/blocks';
import { usePrograms } from '@/lib/hooks/useProjects';
import { isMiniProgramConfig } from '../../lib/miniProgram/blocks';

export function PageBlockSettings({
  block, projectId, clientId, onChange,
}: { block: PageBlock; projectId?: string; clientId?: string; onChange: (b: PageBlock) => void }) {
  switch (block.kind) {
    case 'heading':
      return (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">Heading text</label>
          <input aria-label="Heading text" className="saas-input min-h-[44px] !py-2 text-sm" value={block.text}
            onChange={(e) => onChange({ ...block, text: e.target.value })} placeholder="Heading text" />
          <label className="block text-sm font-semibold">Heading size</label>
          <select aria-label="Heading size" className="saas-input min-h-[44px] !py-2 text-sm" value={block.level}
            onChange={(e) => onChange({ ...block, level: Number(e.target.value) as 1 | 2 | 3 })}>
            <option value={1}>Large</option>
            <option value={2}>Medium</option>
            <option value={3}>Small</option>
          </select>
        </div>
      );
    case 'rich-text':
      return <p className="text-sm text-slate-600 dark:text-slate-300">Edit the text directly in the page.</p>;
    case 'list':
      return (
        <label className="block text-sm font-semibold">List style
        <select aria-label="List style" className="saas-input mt-2 min-h-[44px] !py-2 text-sm" value={block.style}
          onChange={(e) => {
            const style = e.target.value as 'bulleted' | 'numbered';
            // Swap the outer tag so the rendered marker style follows the setting.
            const html = style === 'numbered'
              ? block.html.replace(/^<ul>/, '<ol>').replace(/<\/ul>$/, '</ol>')
              : block.html.replace(/^<ol>/, '<ul>').replace(/<\/ol>$/, '</ul>');
            onChange({ ...block, style, html });
          }}>
          <option value="bulleted">Bulleted</option>
          <option value="numbered">Numbered</option>
        </select></label>
      );
    case 'people':
    case 'kpi-grid':
    case 'activity-timeline':
      return (
        <label className="block text-sm font-semibold">Block title
        <input aria-label="Block title" className="saas-input mt-2 min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
          onChange={(e) => onChange({ ...block, title: e.target.value } as PageBlock)} placeholder="Title (optional)" /></label>
      );
    case 'chart':
      return (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">Block title</label>
          <input aria-label="Block title" className="saas-input min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
            onChange={(e) => onChange({ ...block, title: e.target.value })} placeholder="Title (optional)" />
          <label className="block text-sm font-semibold">Chart data</label>
          <select aria-label="Chart data" className="saas-input min-h-[44px] !py-2 text-sm" value={block.source}
            onChange={(e) => onChange({ ...block, source: e.target.value as ChartSource })}>
            <option value="activity-by-day">Activity by day</option>
            <option value="activity-by-verb">Activity by type</option>
            <option value="kpi-results">KPI results</option>
          </select>
          <label className="block text-sm font-semibold">Chart type</label>
          <select aria-label="Chart type" className="saas-input min-h-[44px] !py-2 text-sm" value={block.chartType}
            onChange={(e) => onChange({ ...block, chartType: e.target.value as ChartType })}>
            <option value="bar">Bar</option>
            <option value="line">Line</option>
          </select>
        </div>
      );
    case 'program-link':
      return <ProgramPicker programId={block.programId ?? null} projectId={projectId ?? ''}
        onChange={(programId) => onChange({ ...block, programId })} />;
    case 'mini-program':
      return <ProgramPicker programId={block.programId} projectId={projectId ?? ''} miniOnly
        onChange={(programId) => onChange({ ...block, programId })} />;
    case 'kanban':
      return (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">Block title</label>
          <input aria-label="Block title" className="saas-input min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
            onChange={(e) => onChange({ ...block, title: e.target.value })} placeholder="Title (optional)" />
          {block.columns.map((col, i) => (
            <label key={col.id} className="block text-sm font-semibold">Column {i + 1}
            <input aria-label={`Column ${i + 1}`} className="saas-input mt-2 min-h-[44px] !py-2 text-sm" value={col.title}
              onChange={(e) => onChange({
                ...block,
                columns: block.columns.map((c, j) => (j === i ? { ...c, title: e.target.value } : c)),
              })}
              placeholder={`Column ${i + 1}`} /></label>
          ))}
        </div>
      );
    case 'exception-radar':
    case 'smart-inbox':
    case 'drafts-kanban':
    case 'yard-map':
    case 'railway-terminal':
    case 'pod-tracker':
    case 'omni-docs':
    case 'crm-clients':
    case 'vat-matrix':
    case 'invoices':
    case 'ltl-matches':
    case 'client-current-situation':
    case 'client-timeline':
      return (
        <label className="block text-sm font-semibold">Block title
        <input aria-label="Block title" className="saas-input mt-2 min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
          onChange={(e) => onChange({ ...block, title: e.target.value } as PageBlock)} placeholder="Title (optional)" /></label>
      );
    case 'fleet-telematics':
      return (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">Block title</label>
          <input aria-label="Block title" className="saas-input min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
            onChange={(e) => onChange({ ...block, title: e.target.value })} placeholder="Title (optional)" />
          <label className="block text-sm font-semibold">Max vehicles (0 = all)</label>
          <input aria-label="Max vehicles (0 = all)" type="number" min={0} max={12} className="saas-input min-h-[44px] !py-2 text-sm" value={block.maxVehicles}
            onChange={(e) => onChange({ ...block, maxVehicles: Math.max(0, Number(e.target.value) || 0) })} />
        </div>
      );
    case 'spot-quote':
      return (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">Block title</label>
          <input aria-label="Block title" className="saas-input min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
            onChange={(e) => onChange({ ...block, title: e.target.value })} placeholder="Title (optional)" />
          <label className="block text-sm font-semibold">Default margin %</label>
          <input aria-label="Default margin %" type="number" min={0} max={50} className="saas-input min-h-[44px] !py-2 text-sm" value={block.defaultMarginPct}
            onChange={(e) => onChange({ ...block, defaultMarginPct: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })} />
        </div>
      );
    case 'omni-chat':
      return (
        <div className="space-y-2">
          <label className="block text-sm font-semibold">Block title</label>
          <input aria-label="Block title" className="saas-input min-h-[44px] !py-2 text-sm" value={block.title ?? ''}
            onChange={(e) => onChange({ ...block, title: e.target.value })} placeholder="Title (optional)" />
          <label className="block text-sm font-semibold">Auto-translate incoming to</label>
          <select aria-label="Auto-translate incoming to" className="saas-input min-h-[44px] !py-2 text-sm" value={block.translateTo}
            onChange={(e) => onChange({ ...block, translateTo: e.target.value })}>
            <option value="">Off</option>
            <option value="English">English</option>
            <option value="Slovenian">Slovenian</option>
            <option value="German">German</option>
            <option value="Italian">Italian</option>
            <option value="Croatian">Croatian</option>
            <option value="Polish">Polish</option>
            <option value="French">French</option>
            <option value="Spanish">Spanish</option>
          </select>
        </div>
      );
    default:
      return null;
  }
}

function ProgramPicker({ programId, projectId, miniOnly, onChange }: { programId: string | null; projectId: string; miniOnly?: boolean; onChange: (id: string | null) => void }) {
  const { data: programs, isLoading, isError, refetch } = usePrograms(projectId);
  const choices = (programs ?? []).filter(p => !miniOnly || isMiniProgramConfig(p.config));
  if (isError) return (
    <div role="alert" className="text-sm text-vx-danger">
      Could not load programs. <button type="button" className="min-h-11 underline" onClick={() => void refetch()}>Retry</button>
    </div>
  );
  return (
    <label className="block text-sm font-semibold">Program
    <select aria-label="Program" className="saas-input mt-2 min-h-[44px] !py-2 text-sm" value={programId ?? ''}
      disabled={isLoading}
      onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{isLoading ? 'Loading…' : miniOnly ? 'Pick a program…' : 'All programs in this project'}</option>
      {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    {miniOnly && !isLoading && !choices.length && (
      <span className="mt-2 block text-sm font-normal text-vx-ink-2">Create a mini program in the project overview first.</span>
    )}
    </label>
  );
}
