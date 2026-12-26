'use client';

import { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, UploadCloud, Save, Download, Plus, Trash2, ArrowUp, ArrowDown,
  Wand2, CheckCircle2, Table2, Columns, GripVertical,
} from 'lucide-react';
import { VxBadge, VxButton, VxCard, VxInput, VxSelect, VxSkeleton } from '@vectra/ui';
import { useProgram, useUpdateProgram } from '@/lib/hooks/useProjects';
import { parseFile, inferColumns, type ParsedFile } from '@/lib/programBuilder/parse';
import { applyPipeline, projectColumns, derivedColumns } from '@/lib/programBuilder/engine';
import {
  emptyPipeline, type PipelineConfig, type TransformStep, type TransformOp, type Row, type ColumnType,
} from '@/lib/programBuilder/types';
import { isMiniProgramConfig } from '@/lib/miniProgram/blocks';
import MiniProgramBuilderView from '@/components/miniProgram/MiniProgramBuilderView';

const uid = () => Math.random().toString(36).slice(2, 10);

const TYPE_BADGE: Record<ColumnType, string> = {
  number: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  date: 'bg-vx-accent-soft text-vx-accent',
  email: 'bg-vx-st-exception-bg text-vx-st-exception-fg',
  text: 'bg-vx-surface-2 text-vx-ink-2',
  empty: 'bg-vx-surface-2 text-vx-ink-3',
};

const OPS: { op: TransformOp; label: string }[] = [
  { op: 'trim', label: 'Trim whitespace' },
  { op: 'case', label: 'Change case' },
  { op: 'replace', label: 'Find & replace' },
  { op: 'extract', label: 'Regex extract → new column' },
  { op: 'split', label: 'Split column' },
  { op: 'concat', label: 'Combine columns' },
  { op: 'computed', label: 'Computed column (math)' },
  { op: 'rename', label: 'Rename column' },
  { op: 'drop', label: 'Drop column' },
  { op: 'filter', label: 'Filter rows' },
  { op: 'code', label: 'Custom code (JS)' },
];

function newStep(op: TransformOp, col: string): TransformStep {
  const id = uid();
  switch (op) {
    case 'trim': return { id, op, column: col };
    case 'case': return { id, op, column: col, mode: 'upper' };
    case 'replace': return { id, op, column: col, find: '', replace: '', regex: false };
    case 'extract': return { id, op, column: col, pattern: '', into: `${col}_extracted` };
    case 'split': return { id, op, column: col, delimiter: ',', into: [`${col}_1`, `${col}_2`] };
    case 'concat': return { id, op, columns: [col], separator: ' ', into: 'combined' };
    case 'computed': return { id, op, left: col, operator: '+', right: col, into: 'result' };
    case 'rename': return { id, op, column: col, to: col };
    case 'drop': return { id, op, column: col };
    case 'filter': return { id, op, column: col, condition: 'not_empty', value: '' };
    case 'code': return { id, op, code: '// row.total = Number(row.price) * Number(row.qty)\n// return false to exclude the row' };
  }
}

export default function ProgramBuilderPage() {
  const params = useParams<{ slug: string; id: string }>();
  const slug = params?.slug ?? '';
  const id = params?.id as string;
  const { data: program, isLoading } = useProgram(id);
  const update = useUpdateProgram(id);

  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [fileName, setFileName] = useState('');
  const [sheet, setSheet] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [pipeline, setPipeline] = useState<PipelineConfig>(emptyPipeline());
  const [seeded, setSeeded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  // Seed pipeline from the saved program config once.
  if (!seeded && program) {
    const cfg = program.config as unknown as PipelineConfig;
    if (cfg && cfg.version === 1) setPipeline(cfg);
    setSeeded(true);
  }

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const pf = await parseFile(file);
    setParsed(pf);
    const first = pf.sheets[0] ?? '';
    loadSheet(pf, first);
  }

  function loadSheet(pf: ParsedFile, name: string) {
    setSheet(name);
    const { headers, rows: r } = pf.readSheet(name);
    setRows(r);
    setPipeline((prev) => ({
      ...prev,
      sheetName: name,
      // Keep saved column mapping if it matches the file; otherwise infer fresh.
      columns: prev.columns.length > 0 && prev.columns.every((c) => headers.includes(c.key))
        ? prev.columns
        : inferColumns(headers, r),
    }));
  }

  const headers = useMemo(() => pipeline.columns.map((c) => c.key), [pipeline.columns]);
  const availableCols = useMemo(() => derivedColumns(headers, pipeline.steps), [headers, pipeline.steps]);

  const previewResult = useMemo(() => {
    try {
      const transformed = applyPipeline(rows.slice(0, 50), pipeline.steps);
      return { rows: projectColumns(transformed, pipeline.columns), error: null };
    } catch (error) {
      return { rows: [] as Row[], error: error instanceof Error ? error.message : 'Unable to calculate preview.' };
    }
  }, [rows, pipeline.steps, pipeline.columns]);
  const preview = previewResult.rows;

  const previewCols = useMemo(
    () => (preview[0] ? Object.keys(preview[0]) : []),
    [preview],
  );

  // ── Mutators ──────────────────────────────────────────────────────────────
  const setSteps = (steps: TransformStep[]) => setPipeline((p) => ({ ...p, steps }));
  const addStep = (op: TransformOp) => setSteps([...pipeline.steps, newStep(op, availableCols[0] ?? '')]);
  const updateStep = (i: number, patch: Partial<TransformStep>) =>
    setSteps(pipeline.steps.map((s, idx) => (idx === i ? ({ ...s, ...patch } as TransformStep) : s)));
  const removeStep = (i: number) => setSteps(pipeline.steps.filter((_, idx) => idx !== i));
  const moveStep = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= pipeline.steps.length) return;
    const next = [...pipeline.steps];
    [next[i], next[j]] = [next[j], next[i]];
    setSteps(next);
  };
  const setColumn = (key: string, patch: { label?: string; included?: boolean }) =>
    setPipeline((p) => ({
      ...p,
      columns: p.columns.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    }));

  async function save() {
    await update.mutateAsync({ config: pipeline as unknown as Record<string, unknown>, status: 'published' });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function runDownload() {
    setRunError(null);
    try {
      const transformed = applyPipeline(rows, pipeline.steps);
      const { downloadRows } = await import('@/lib/programBuilder/exporter');
      downloadRows(projectColumns(transformed, pipeline.columns), pipeline.output);
    } catch (error) {
      setRunError(error instanceof Error ? error.message : 'Unable to export results.');
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-8 text-vx-ink sm:px-6 lg:px-8">
        <div role="status" className="mx-auto max-w-7xl space-y-6">
          <VxSkeleton shape="line" width="28%" height={28} announce />
          <VxSkeleton shape="block" height={220} />
        </div>
      </div>
    );
  }
  if (!program) {
    return (
      <div className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-16 text-vx-ink">
        <div className="mx-auto max-w-3xl">
          <VxCard padding="lg">
            <h1 className="text-vx-display font-semibold text-vx-ink">Program not found</h1>
            <p className="mt-2 text-vx-body text-vx-ink-2">
              This program may have been removed or you no longer have access to it.
            </p>
            <Link
              href={`/w/${encodeURIComponent(slug)}/programs`}
              className="mt-4 inline-flex min-h-11 items-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
            >
              Back to programs
            </Link>
          </VxCard>
        </div>
      </div>
    );
  }

  // v2 (block-based mini program) → new builder; v1/legacy → the linear builder below.
  if (isMiniProgramConfig(program.config)) {
    return <MiniProgramBuilderView program={program} workspaceSlug={slug} />;
  }

  return (
    <div className="min-h-[calc(100vh-64px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {(previewResult.error || runError) && (
          <p role="alert" className="mb-4 rounded-vx-md border border-vx-danger bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
            {previewResult.error || runError}
          </p>
        )}
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            {program.project_id && (
              <Link
                href={`/w/${encodeURIComponent(slug)}/projects/${encodeURIComponent(program.project_id)}`}
                className="mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-vx-md px-2 text-vx-body font-semibold text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Project
              </Link>
            )}
            <h1 className="flex items-center gap-2 text-vx-display font-semibold text-vx-ink [overflow-wrap:anywhere]">
              <Wand2 className="h-6 w-6 shrink-0 text-vx-accent" aria-hidden="true" /> {program.name}
            </h1>
            <p className="mt-1 text-vx-body text-vx-ink-2 capitalize">{program.type} program</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {saved && (
              <VxBadge variant="accent" className="gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Saved
              </VxBadge>
            )}
            <VxButton
              variant="secondary"
              size="lg"
              className="min-h-11"
              loading={update.isPending}
              disabled={update.isPending}
              leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
              onClick={save}
            >
              Save pipeline
            </VxButton>
            <VxButton
              variant="primary"
              size="lg"
              className="min-h-11"
              disabled={rows.length === 0}
              leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              onClick={runDownload}
            >
              Run &amp; download
            </VxButton>
          </div>
        </div>

        {/* Source */}
        {rows.length === 0 ? (
          <VxCard padding="lg" className="border-2 border-dashed border-vx-line-strong transition-colors hover:border-vx-accent">
            <label className="flex cursor-pointer flex-col items-center gap-3 rounded-vx-md py-12 text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vx-accent">
              <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={onUpload} />
              <div className="flex h-14 w-14 items-center justify-center rounded-vx-full bg-vx-accent-soft text-vx-accent">
                <UploadCloud className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-vx-heading font-semibold text-vx-ink">Upload a sample file</p>
              <p className="max-w-sm text-vx-body text-vx-ink-2">
                Excel (.xlsx) or CSV. The builder detects your columns automatically, then you add
                transform steps and preview the result live.
              </p>
            </label>
          </VxCard>
        ) : (
          <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
            {/* ── Left: mapping + steps ─────────────────────────────────── */}
            <div className="min-w-0 space-y-6">
              {/* File / sheet */}
              <VxCard padding="md">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 truncate text-vx-body font-semibold text-vx-ink">
                    <Table2 className="h-4 w-4 shrink-0 text-vx-accent" aria-hidden="true" /> {fileName}
                  </span>
                  <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-vx-md px-2 text-vx-label font-semibold text-vx-accent hover:bg-vx-surface-2 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vx-accent">
                    Replace
                    <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={onUpload} />
                  </label>
                </div>
                {parsed && parsed.sheets.length > 1 && (
                  <VxSelect
                    aria-label="Worksheet"
                    size="md"
                    value={sheet}
                    onChange={(e) => parsed && loadSheet(parsed, e.target.value)}
                    className="mt-3 min-h-11"
                  >
                    {parsed.sheets.map((s) => <option key={s} value={s}>{s}</option>)}
                  </VxSelect>
                )}
                <p className="mt-2 text-vx-label text-vx-ink-2">{rows.length} rows detected</p>
              </VxCard>

              {/* Column mapping */}
              <VxCard padding="md">
                <h2 className="mb-3 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                  <Columns className="h-4 w-4 text-vx-accent" aria-hidden="true" /> Columns
                </h2>
                <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                  {pipeline.columns.map((c) => (
                    <div key={c.key} className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Include ${c.label || c.key}`}
                        checked={c.included}
                        onChange={(e) => setColumn(c.key, { included: e.target.checked })}
                        className="h-5 w-5 shrink-0 rounded-vx-sm border-vx-line-strong accent-vx-accent"
                      />
                      <input
                        aria-label={`Column label for ${c.key}`}
                        value={c.label}
                        onChange={(e) => setColumn(c.key, { label: e.target.value })}
                        className="min-h-11 min-w-0 flex-1 truncate rounded-vx-sm bg-transparent px-1.5 text-vx-body font-semibold text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                      />
                      <VxBadge variant="neutral" className={TYPE_BADGE[c.type]}>{c.type}</VxBadge>
                    </div>
                  ))}
                </div>
              </VxCard>

              {/* Steps */}
              <VxCard padding="md">
                <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Transform steps</h2>
                <div className="space-y-3">
                  {pipeline.steps.map((s, i) => (
                    <StepCard key={s.id} step={s} index={i} columns={availableCols}
                      onChange={(patch) => updateStep(i, patch)}
                      onRemove={() => removeStep(i)}
                      onMove={(d) => moveStep(i, d)}
                      canUp={i > 0} canDown={i < pipeline.steps.length - 1} />
                  ))}
                  {pipeline.steps.length === 0 && (
                    <p className="text-vx-label text-vx-ink-2">No steps yet. Add one below to start transforming.</p>
                  )}
                </div>
                {/* Add-step palette */}
                <details className="mt-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-vx-md px-2 text-vx-body font-semibold text-vx-accent hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent">
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add step
                  </summary>
                  <div className="mt-2 grid grid-cols-1 gap-1">
                    {OPS.map((o) => (
                      <button
                        key={o.op}
                        type="button"
                        onClick={() => addStep(o.op)}
                        className="min-h-11 rounded-vx-md px-3 text-left text-vx-label font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </details>
              </VxCard>

              {/* Output */}
              <VxCard padding="md" className="space-y-3">
                <h2 className="text-vx-heading font-semibold text-vx-ink">Output</h2>
                <div className="flex gap-2">
                  {(['xlsx', 'csv'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={pipeline.output.format === f}
                      onClick={() => setPipeline((p) => ({ ...p, output: { ...p.output, format: f } }))}
                      className={`min-h-11 flex-1 rounded-vx-md border text-vx-body font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent ${
                        pipeline.output.format === f
                          ? 'border-vx-accent bg-vx-accent-soft text-vx-accent'
                          : 'border-vx-line-strong bg-vx-surface text-vx-ink-2 hover:bg-vx-surface-2'
                      }`}
                    >
                      {f.toUpperCase()}
                    </button>
                  ))}
                </div>
                <VxInput
                  aria-label="Output file name"
                  size="lg"
                  className="min-h-11"
                  value={pipeline.output.fileName}
                  onChange={(e) => setPipeline((p) => ({ ...p, output: { ...p.output, fileName: e.target.value } }))}
                  placeholder="output.xlsx"
                />
              </VxCard>
            </div>

            {/* ── Right: live preview ───────────────────────────────────── */}
            <VxCard padding="md" className="!p-0 min-w-0 self-start overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vx-line px-4 py-3">
                <h2 className="text-vx-heading font-semibold text-vx-ink">Live preview</h2>
                <span className="text-vx-label text-vx-ink-2">{preview.length} rows · {previewCols.length} columns</span>
              </div>
              <div className="max-h-[70vh] overflow-x-auto">
                <table className="w-full whitespace-nowrap text-vx-body">
                  <thead className="sticky top-0 bg-vx-surface-2">
                    <tr>
                      {previewCols.map((c) => (
                        <th
                          key={c}
                          scope="col"
                          className="border-r border-vx-line px-3 py-2.5 text-left text-vx-label font-semibold text-vx-ink last:border-0"
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-vx-line">
                    {preview.slice(0, 30).map((r, i) => (
                      <tr key={i} className="hover:bg-vx-surface-2">
                        {previewCols.map((c) => (
                          <td
                            key={c}
                            className="max-w-[220px] truncate border-r border-vx-line px-3 py-2 text-vx-body text-vx-ink-2 last:border-0"
                          >
                            {String(r[c] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </VxCard>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Step card (inline editor per operation) ───────────────────────────────────

const STEP_INPUT_CLASS =
  'min-h-11 w-full rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-label text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent';

function StepCard({
  step, index, columns, onChange, onRemove, onMove, canUp, canDown,
}: {
  step: TransformStep; index: number; columns: string[];
  onChange: (patch: Partial<TransformStep>) => void;
  onRemove: () => void; onMove: (dir: -1 | 1) => void; canUp: boolean; canDown: boolean;
}) {
  const ColSelect = ({ value, onSet, label = 'Column' }: { value: string; onSet: (v: string) => void; label?: string }) => (
    <select aria-label={label} value={value} onChange={(e) => onSet(e.target.value)} className={STEP_INPUT_CLASS}>
      {columns.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
  const txt = (value: string, onSet: (v: string) => void, ph = '', ariaLabel?: string) => (
    <input aria-label={ariaLabel || ph || 'Value'} value={value} onChange={(e) => onSet(e.target.value)} placeholder={ph} className={STEP_INPUT_CLASS} />
  );

  return (
    <div className="rounded-vx-md border border-vx-line bg-vx-surface-2 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-vx-label font-semibold text-vx-ink">
          <GripVertical className="h-3.5 w-3.5 text-vx-ink-3" aria-hidden="true" /> {index + 1}. {step.op}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`Move step ${index + 1} up`}
            onClick={() => onMove(-1)}
            disabled={!canUp}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-surface hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent disabled:opacity-30"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Move step ${index + 1} down`}
            onClick={() => onMove(1)}
            disabled={!canDown}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-surface hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent disabled:opacity-30"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Remove step ${index + 1}`}
            onClick={onRemove}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-surface hover:text-vx-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {step.op === 'trim' && <div className="col-span-2"><ColSelect value={step.column} onSet={(v) => onChange({ column: v })} /></div>}

        {step.op === 'case' && (<>
          <ColSelect value={step.column} onSet={(v) => onChange({ column: v })} />
          <select aria-label="Case mode" value={step.mode} onChange={(e) => onChange({ mode: e.target.value as any })} className={STEP_INPUT_CLASS}>
            <option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="title">Title Case</option>
          </select>
        </>)}

        {step.op === 'replace' && (<>
          <ColSelect value={step.column} onSet={(v) => onChange({ column: v })} />
          <label className="flex min-h-11 items-center gap-2 text-vx-label text-vx-ink-2">
            <input type="checkbox" className="h-4 w-4 accent-vx-accent" checked={!!step.regex} onChange={(e) => onChange({ regex: e.target.checked })} /> regex
          </label>
          {txt(step.find, (v) => onChange({ find: v }), 'find', 'Find text')}
          {txt(step.replace, (v) => onChange({ replace: v }), 'replace with', 'Replace with')}
        </>)}

        {step.op === 'extract' && (<>
          <ColSelect value={step.column} onSet={(v) => onChange({ column: v })} />
          {txt(step.into, (v) => onChange({ into: v }), 'new column', 'Target column')}
          <div className="col-span-2">{txt(step.pattern, (v) => onChange({ pattern: v }), 'regex, e.g. (\\d{4})', 'Regex pattern')}</div>
        </>)}

        {step.op === 'split' && (<>
          <ColSelect value={step.column} onSet={(v) => onChange({ column: v })} />
          {txt(step.delimiter, (v) => onChange({ delimiter: v }), 'delimiter', 'Delimiter')}
          <div className="col-span-2">{txt(step.into.join(', '), (v) => onChange({ into: v.split(',').map((s) => s.trim()) }), 'new columns, comma-separated', 'New column names')}</div>
        </>)}

        {step.op === 'concat' && (<>
          <div className="col-span-2">{txt(step.columns.join(', '), (v) => onChange({ columns: v.split(',').map((s) => s.trim()) }), 'columns to combine, comma-separated', 'Columns to combine')}</div>
          {txt(step.separator, (v) => onChange({ separator: v }), 'separator', 'Separator')}
          {txt(step.into, (v) => onChange({ into: v }), 'new column', 'Target column')}
        </>)}

        {step.op === 'computed' && (<>
          <ColSelect label="Left column" value={step.left} onSet={(v) => onChange({ left: v })} />
          <select aria-label="Math operator" value={step.operator} onChange={(e) => onChange({ operator: e.target.value as any })} className={STEP_INPUT_CLASS}>
            <option value="+">+</option><option value="-">−</option><option value="*">×</option><option value="/">÷</option>
          </select>
          <ColSelect label="Right column" value={step.right} onSet={(v) => onChange({ right: v })} />
          {txt(step.into, (v) => onChange({ into: v }), 'new column', 'Result column')}
        </>)}

        {step.op === 'rename' && (<>
          <ColSelect value={step.column} onSet={(v) => onChange({ column: v })} />
          {txt(step.to, (v) => onChange({ to: v }), 'new name', 'New column name')}
        </>)}

        {step.op === 'drop' && <div className="col-span-2"><ColSelect value={step.column} onSet={(v) => onChange({ column: v })} /></div>}

        {step.op === 'filter' && (<>
          <ColSelect value={step.column} onSet={(v) => onChange({ column: v })} />
          <select aria-label="Filter condition" value={step.condition} onChange={(e) => onChange({ condition: e.target.value as any })} className={STEP_INPUT_CLASS}>
            <option value="not_empty">is not empty</option><option value="equals">equals</option>
            <option value="not_equals">does not equal</option><option value="contains">contains</option>
            <option value="gt">greater than</option><option value="lt">less than</option><option value="regex">matches regex</option>
          </select>
          {step.condition !== 'not_empty' && <div className="col-span-2">{txt(step.value ?? '', (v) => onChange({ value: v }), 'value', 'Filter value')}</div>}
        </>)}

        {step.op === 'code' && (
          <div className="col-span-2 space-y-2">
            <textarea
              aria-label="Custom transform JavaScript"
              className="w-full rounded-vx-md border border-vx-line-strong bg-vx-surface p-3 font-mono text-vx-label text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
              rows={6}
              value={step.code}
              onChange={(e) => onChange({ code: e.target.value })}
              placeholder={'// row.total = Number(row.price) * Number(row.qty)\n// return false to exclude the row'}
            />
            <div className="space-y-0.5 rounded-vx-md border border-vx-line bg-vx-surface p-2.5 text-vx-label text-vx-ink-2">
              <p><span className="font-mono text-vx-accent">row.col = value</span> — add or overwrite a column</p>
              <p><span className="font-mono text-vx-accent">return false</span> — exclude this row from output</p>
              <p><span className="font-mono text-vx-accent">Number(row.x)</span> — parse column as number</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
