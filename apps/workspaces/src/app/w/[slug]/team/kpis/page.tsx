'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import { ArrowLeft, Gauge, Plus, Loader2, Trash2, Play, Info } from 'lucide-react';
import { VxBadge, VxButton, VxCard, VxEmptyState, VxInput, VxSelect } from '@vectra/ui';
import {
  useKpiRules, useKpiSummary, useCreateKpiRule, useDeleteKpiRule, useRunKpiEvaluation,
} from '@/lib/hooks/useKpi';
import { useProjects } from '@/lib/hooks/useProjects';
import { useTeam } from '@/lib/hooks/useTeam';
import { SOURCE_TYPES, type KpiSourceType, type CreateKpiRuleInput } from '@/lib/api/kpi.api';

const SOURCE_LABELS: Record<KpiSourceType, { label: string; description: string; computable: boolean }> = {
  outlook_calendar: {
    label: 'Outlook workday %',
    description: 'Actual % of the workday spent on the project vs. the planned % from project assignments. Computed from Outlook meetings categorized to the project — sync the project\'s calendar block first.',
    computable: true,
  },
  activity_volume: {
    label: 'Activity volume',
    description: 'Count of recorded activity events for the member vs. a target threshold.',
    computable: true,
  },
  task_completion: {
    label: 'Task completion rate',
    description: '% of assigned tasks completed vs. total assigned.',
    computable: false,
  },
  on_time_delivery: {
    label: 'On-time delivery',
    description: '% of deliverables completed by their deadline.',
    computable: false,
  },
  response_time: {
    label: 'Response time SLA',
    description: 'Average time between a trigger event and the member\'s response, vs. an SLA threshold.',
    computable: false,
  },
  project_value: {
    label: 'Project value attribution',
    description: 'Revenue/value attributed to a project, apportioned to assigned members by planned %.',
    computable: false,
  },
};

export default function TeamKpisPage() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const teamHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/team') : '/team';
  const { data: rules, isLoading } = useKpiRules();
  const { data: summary } = useKpiSummary();
  const { data: projects } = useProjects();
  const { data: members } = useTeam();
  const createRule = useCreateKpiRule();
  const deleteRule = useDeleteKpiRule();
  const runEvaluation = useRunKpiEvaluation();

  const [open, setOpen] = useState(false);

  const projectName = (id: string | null) => projects?.find((p) => p.id === id)?.name ?? '—';
  const memberName = (id: string) => {
    const m = members?.find((m) => m.id === id);
    return m ? `${m.first_name} ${m.last_name}` : id;
  };

  async function runNow() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    await runEvaluation.mutateAsync({ periodStart: start.toISOString(), periodEnd: now.toISOString() });
  }

  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-5xl px-4 py-8 lg:px-8">
        <Link
          href={teamHref}
          className="mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-vx-sm text-vx-body font-medium text-vx-ink-2 hover:text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Team
        </Link>

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-vx-display font-semibold tracking-tight text-vx-ink sm:text-3xl">
              <Gauge className="h-7 w-7 text-vx-accent" aria-hidden="true" /> Team KPIs
            </h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">
              Define rules for how the platform tracks performance per employee and project.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <VxButton
              type="button"
              variant="secondary"
              size="lg"
              loading={runEvaluation.isPending}
              onClick={runNow}
              leftIcon={<Play className="h-4 w-4" />}
            >
              Run evaluation (this month)
            </VxButton>
            <VxButton
              type="button"
              variant="primary"
              size="lg"
              onClick={() => setOpen((v) => !v)}
              leftIcon={<Plus className="h-4 w-4" />}
            >
              New rule
            </VxButton>
          </div>
        </div>

        {open && (
          <RuleBuilderForm
            projects={projects ?? []}
            members={members ?? []}
            onCancel={() => setOpen(false)}
            onSubmit={async (data) => { await createRule.mutateAsync(data); setOpen(false); }}
            submitting={createRule.isPending}
          />
        )}

        <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Rules</h2>
        {isLoading ? (
          <div role="status" className="flex items-center justify-center gap-2 py-10 text-vx-body text-vx-ink-2">
            <Loader2 className="h-5 w-5 animate-vx-spin" aria-hidden="true" /> Loading…
          </div>
        ) : (rules ?? []).length === 0 ? (
          <VxCard variant="raised" className="mb-8">
            <VxEmptyState
              headingAs="h3"
              variant="empty"
              title="No KPI rules yet"
              body="Create a rule to start tracking performance per employee and project."
            />
          </VxCard>
        ) : (
          <div className="mb-8 space-y-2">
            {(rules ?? []).map((r) => {
              const meta = SOURCE_LABELS[r.source_type];
              return (
                <VxCard key={r.id} padding="md" className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-vx-ink">{r.name}</p>
                    <p className="truncate text-vx-label text-vx-ink-2">
                      {meta.label} · {r.target_project_id ? projectName(r.target_project_id) : 'All projects'}
                      {!meta.computable && <span className="ml-1.5 text-vx-risk-a-fg">(not yet computed)</span>}
                    </p>
                  </div>
                  {!r.is_active && <VxBadge variant="neutral">Inactive</VxBadge>}
                  <button
                    type="button"
                    aria-label={`Delete rule ${r.name}`}
                    onClick={() => deleteRule.mutate(r.id)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-risk-r-bg hover:text-vx-risk-r-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </VxCard>
              );
            })}
          </div>
        )}

        <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Results</h2>
        {(summary ?? []).length === 0 ? (
          <VxCard variant="raised">
            <VxEmptyState
              headingAs="h3"
              variant="empty"
              icon={<Info className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
              title="No evaluation results yet"
              body="Create a rule and run an evaluation to see member performance results."
            />
          </VxCard>
        ) : (
          <VxCard variant="raised" className="overflow-x-auto !p-0">
            <table className="w-full text-vx-body">
              <thead>
                <tr className="border-b border-vx-line bg-vx-surface-2 text-left text-vx-label font-semibold uppercase tracking-wider text-vx-ink-2">
                  <th className="p-3">Member</th>
                  <th className="p-3">Rule</th>
                  <th className="p-3">Actual</th>
                  <th className="p-3">Target</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vx-line">
                {(summary ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="p-3 font-medium text-vx-ink">{memberName(r.user_id)}</td>
                    <td className="p-3 text-vx-ink-2">{r.rule_name}</td>
                    <td className="p-3 font-mono tabular-nums text-vx-ink">{r.actual_value ?? '—'}</td>
                    <td className="p-3 font-mono tabular-nums text-vx-ink">{r.target_value ?? '—'}</td>
                    <td className="p-3">
                      <VxBadge
                        className={
                          r.status === 'computed'
                            ? 'bg-vx-risk-g-bg text-vx-risk-g-fg'
                            : r.status === 'unavailable'
                              ? 'bg-vx-risk-a-bg text-vx-risk-a-fg'
                              : 'bg-vx-surface-2 text-vx-ink-2'
                        }
                      >
                        {r.status}
                      </VxBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </VxCard>
        )}
      </div>
    </div>
  );
}

function RuleBuilderForm({
  projects, members, onCancel, onSubmit, submitting,
}: {
  projects: { id: string; name: string }[];
  members: { id: string; first_name: string; last_name: string }[];
  onCancel: () => void;
  onSubmit: (data: CreateKpiRuleInput) => Promise<void>;
  submitting: boolean;
}) {
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<KpiSourceType>('activity_volume');
  const [targetProjectId, setTargetProjectId] = useState('');
  const [targetUserId, setTargetUserId] = useState('');
  const [threshold, setThreshold] = useState(10);
  const [weight, setWeight] = useState(1);

  const meta = SOURCE_LABELS[sourceType];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onSubmit({
      name: name.trim(),
      source_type: sourceType,
      target_project_id: targetProjectId || null,
      target_user_id: targetUserId || null,
      threshold,
      weight,
      condition: sourceType === 'outlook_calendar' ? { basis: 'planned_vs_actual_workday' } : {},
    });
  }

  return (
    <VxCard variant="raised" className="mb-8">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <VxInput
            label="Rule name"
            size="lg"
            value={name}
            autoFocus
            required
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Workday allocation — Q3 Import Project"
          />
          <VxSelect
            label="Rule type"
            size="lg"
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value as KpiSourceType)}
          >
            {SOURCE_TYPES.map((t) => <option key={t} value={t}>{SOURCE_LABELS[t].label}</option>)}
          </VxSelect>
          <VxSelect
            label="Target project (optional)"
            size="lg"
            value={targetProjectId}
            onChange={(e) => setTargetProjectId(e.target.value)}
          >
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </VxSelect>
          <VxSelect
            label="Target member (optional)"
            size="lg"
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
          >
            <option value="">All assigned members</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.first_name} {m.last_name}</option>)}
          </VxSelect>
          <VxInput
            label="Threshold"
            size="lg"
            type="number"
            value={threshold}
            min={0}
            max={100}
            onChange={(e) => setThreshold(Number(e.target.value))}
          />
          <VxInput
            label="Weight"
            size="lg"
            type="number"
            value={weight}
            min={0}
            max={100}
            onChange={(e) => setWeight(Number(e.target.value))}
          />
        </div>
        <p className="flex items-start gap-1.5 text-vx-label text-vx-ink-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {meta.description}
            {!meta.computable && ' This rule type is not computed automatically yet — evaluations will show as "unavailable" until it ships.'}
          </span>
        </p>
        <div className="flex items-center gap-3">
          <VxButton type="submit" variant="primary" size="lg" loading={submitting} disabled={!name.trim()}>
            Create rule
          </VxButton>
          <VxButton type="button" variant="ghost" size="lg" onClick={onCancel}>
            Cancel
          </VxButton>
        </div>
      </form>
    </VxCard>
  );
}
