'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Users, Plus, Loader2, Activity, Clock, Trash2, ShieldCheck, BarChart3, Briefcase, Target, Gauge, Mail,
} from 'lucide-react';
import {
  VxAvatar, VxBadge, VxButton, VxCard, VxDrawer, VxEmptyState, VxInput, VxKpiTile, VxSelect,
} from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import {
  useTeam, useAddMember, useUpdateMemberRole, useRemoveMember, useMemberStats,
  useUpdateCustomRoleTitle, useMemberAssignments, useAssignProject, useUpdateAssignment, useRemoveAssignment,
} from '@/lib/hooks/useTeam';
import { useProjects } from '@/lib/hooks/useProjects';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import type { TeamMember, TeamMemberRole } from '@/lib/api/team.api';

const TEAM_ROLE_OPTIONS: { value: TeamMemberRole; label: string }[] = [
  { value: 'dispatcher', label: 'Dispatcher' },
  { value: 'logist', label: 'Logist' },
  { value: 'finance', label: 'Finance' },
  { value: 'driver', label: 'Driver' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'admin', label: 'Admin' },
  { value: 'carrier', label: 'Carrier (legacy)' },
  { value: 'shipper', label: 'Shipper (legacy)' },
];

const ROLE_BADGE: Record<string, string> = {
  admin: 'bg-vx-risk-r-bg text-vx-risk-r-fg',
  dispatcher: 'bg-vx-st-transit-bg text-vx-st-transit-fg',
  logist: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  finance: 'bg-vx-risk-a-bg text-vx-risk-a-fg',
  driver: 'bg-vx-accent-soft text-vx-accent',
  viewer: 'bg-vx-surface-2 text-vx-ink-2',
  carrier: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  shipper: 'bg-vx-st-open-bg text-vx-st-open-fg',
};

function timeAgo(iso: string | null): string {
  if (!iso) return 'never';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function TeamPage() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const kpisHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/team/kpis') : '/team/kpis';
  const invitesHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/settings?tab=team') : '/settings?tab=team';

  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data: members, isLoading } = useTeam();
  const addMember = useAddMember();
  const updateRole = useUpdateMemberRole();
  const removeMember = useRemoveMember();

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<TeamMember | null>(null);
  const [form, setForm] = useState<{ email: string; first_name: string; last_name: string; role: TeamMemberRole; password: string }>({ email: '', first_name: '', last_name: '', role: 'dispatcher', password: '' });
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await addMember.mutateAsync({ ...form });
      setForm({ email: '', first_name: '', last_name: '', role: 'dispatcher', password: '' });
      setOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add member');
    }
  }

  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-5xl px-4 py-8 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-vx-display font-semibold tracking-tight text-vx-ink sm:text-3xl">
              <Users className="h-7 w-7 text-vx-accent" aria-hidden="true" /> Team
            </h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">
              Company members and their activity. {isAdmin ? 'Add members, manage roles, or send email invitations.' : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={kpisHref}
              className="inline-flex h-10 items-center gap-2 rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
            >
              <Gauge className="h-4 w-4" aria-hidden="true" /> KPIs
            </Link>
            {isAdmin && (
              <>
                <Link
                  href={invitesHref}
                  className="inline-flex h-10 items-center gap-2 rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                >
                  <Mail className="h-4 w-4" aria-hidden="true" /> Email invites
                </Link>
                <VxButton
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={() => setOpen((v) => !v)}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Add member
                </VxButton>
              </>
            )}
          </div>
        </div>

        {isAdmin && open && (
          <VxCard variant="raised" className="mb-8">
            <form onSubmit={submit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vx-line pb-3">
                <p className="text-vx-body text-vx-ink-2">Create a member account with an initial password, or use email invitations.</p>
                <Link href={invitesHref} className="text-vx-label font-semibold text-vx-accent hover:underline">
                  Send an email invite instead
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <VxInput
                  label="First name"
                  size="lg"
                  value={form.first_name}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))}
                />
                <VxInput
                  label="Last name"
                  size="lg"
                  value={form.last_name}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))}
                />
                <VxInput
                  label="Email"
                  size="lg"
                  type="email"
                  value={form.email}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
                <VxSelect
                  label="Role"
                  size="lg"
                  value={form.role}
                  onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as TeamMemberRole }))}
                >
                  {TEAM_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </VxSelect>
                <div className="sm:col-span-2">
                  <VxInput
                    label="Initial password (share with the member)"
                    size="lg"
                    type="text"
                    value={form.password}
                    required
                    minLength={8}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="min 8 characters"
                  />
                </div>
              </div>
              {error && (
                <p role="alert" className="rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-3">
                <VxButton type="submit" variant="primary" size="lg" loading={addMember.isPending}>
                  Add member
                </VxButton>
                <VxButton type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
                  Cancel
                </VxButton>
              </div>
            </form>
          </VxCard>
        )}

        {isLoading ? (
          <div role="status" className="flex items-center justify-center gap-2 py-16 text-vx-body text-vx-ink-2">
            <Loader2 className="h-5 w-5 animate-vx-spin" aria-hidden="true" /> Loading team…
          </div>
        ) : (members ?? []).length === 0 ? (
          <VxCard variant="raised">
            <VxEmptyState
              headingAs="h2"
              variant="empty"
              title="No team members yet"
              body="Add a member directly or send an email invitation from Settings."
            />
          </VxCard>
        ) : (
          <div className="space-y-2">
            {(members ?? []).map((m) => (
              <VxCard key={m.id} padding="md" className="flex flex-wrap items-center gap-4">
                <VxAvatar name={`${m.first_name} ${m.last_name}`} size={40} decorative />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-vx-ink">
                    {m.first_name} {m.last_name}
                    {m.id === user?.id && <span className="ml-2 text-vx-label text-vx-ink-3">(you)</span>}
                  </p>
                  <p className="truncate text-vx-label text-vx-ink-2">{m.email}</p>
                  <CustomRoleTitle member={m} isAdmin={isAdmin} />
                </div>

                {/* Per-user activity KPIs */}
                <div className="hidden items-center gap-5 text-center sm:flex">
                  <div>
                    <p className="font-mono text-vx-body font-semibold tabular-nums text-vx-ink">{m.total_events}</p>
                    <p className="text-[10px] uppercase tracking-wider text-vx-ink-3">events</p>
                  </div>
                  <div>
                    <p className="font-mono text-vx-body font-semibold tabular-nums text-vx-ink">{m.events_last_7d}</p>
                    <p className="text-[10px] uppercase tracking-wider text-vx-ink-3">7 days</p>
                  </div>
                  <div className="inline-flex items-center gap-1 text-vx-label text-vx-ink-2">
                    <Clock className="h-3 w-3" aria-hidden="true" /> {timeAgo(m.last_activity_at)}
                  </div>
                </div>

                {/* Role */}
                {isAdmin && m.id !== user?.id ? (
                  <select
                    aria-label={`Role for ${m.first_name} ${m.last_name}`}
                    value={m.role}
                    onChange={(e) => updateRole.mutate({ id: m.id, role: e.target.value })}
                    className={`min-h-9 rounded-vx-full border border-vx-line px-2.5 py-1 text-vx-label font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent ${ROLE_BADGE[m.role] ?? 'bg-vx-surface-2 text-vx-ink-2'}`}
                  >
                    {TEAM_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.value}</option>
                    ))}
                  </select>
                ) : (
                  <VxBadge className={`capitalize inline-flex items-center gap-1 ${ROLE_BADGE[m.role] ?? 'bg-vx-surface-2 text-vx-ink-2'}`}>
                    {m.role === 'admin' && <ShieldCheck className="h-3 w-3" aria-hidden="true" />}{m.role}
                  </VxBadge>
                )}

                <button
                  type="button"
                  onClick={() => setSelected(m)}
                  aria-label={`View KPIs & assigned projects for ${m.first_name} ${m.last_name}`}
                  title="View KPIs & assigned projects"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                >
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </button>

                {isAdmin && m.id !== user?.id && (
                  <button
                    type="button"
                    onClick={() => { if (confirm(`Remove ${m.first_name}?`)) removeMember.mutate(m.id); }}
                    aria-label={`Remove ${m.first_name} ${m.last_name}`}
                    title="Remove"
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-vx-md text-vx-ink-2 hover:bg-vx-risk-r-bg hover:text-vx-risk-r-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </VxCard>
            ))}
          </div>
        )}
      </div>

      {/* Per-user KPI drawer */}
      {selected && <MemberStatsDrawer member={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function CustomRoleTitle({ member, isAdmin }: { member: TeamMember; isAdmin: boolean }) {
  const updateTitle = useUpdateCustomRoleTitle();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(member.custom_role_title ?? '');

  if (!isAdmin) {
    return member.custom_role_title ? (
      <p className="truncate text-vx-label text-vx-accent">{member.custom_role_title}</p>
    ) : null;
  }

  if (editing) {
    return (
      <input
        autoFocus
        aria-label={`Job title for ${member.first_name} ${member.last_name}`}
        className="mt-0.5 w-44 rounded-vx-sm border border-vx-line-strong bg-vx-surface px-2 py-0.5 text-vx-label text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
        value={value}
        placeholder="e.g. Dispatcher"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (value.trim() !== (member.custom_role_title ?? '')) {
            updateTitle.mutate({ id: member.id, title: value.trim() || null });
          }
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="truncate text-left text-vx-label text-vx-ink-3 hover:text-vx-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent rounded-vx-sm"
    >
      {member.custom_role_title || '+ Set job title'}
    </button>
  );
}

function MemberStatsDrawer({ member, onClose }: { member: TeamMember; onClose: () => void }) {
  const { data: stats, isLoading } = useMemberStats(member.id);
  return (
    <VxDrawer open onClose={onClose} title={`${member.first_name} ${member.last_name}`} width="md">
      <div className="mb-6 flex items-center gap-3">
        <VxAvatar name={`${member.first_name} ${member.last_name}`} size={40} decorative />
        <p className="text-vx-body text-vx-ink-2">{member.email}</p>
      </div>

      {isLoading ? (
        <div role="status" className="flex items-center justify-center gap-2 py-10 text-vx-body text-vx-ink-2">
          <Loader2 className="h-5 w-5 animate-vx-spin" aria-hidden="true" /> Loading…
        </div>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3">
            <VxKpiTile
              label="Total events"
              value={stats?.total_events ?? 0}
              status={<Activity className="h-4 w-4 text-vx-accent" aria-hidden="true" />}
            />
            <VxKpiTile
              label="Last 7 days"
              value={stats?.events_last_7d ?? 0}
              status={<Clock className="h-4 w-4 text-vx-risk-a-fg" aria-hidden="true" />}
            />
          </div>
          <p className="mb-4 text-vx-label text-vx-ink-2">Last active: {timeAgo(stats?.last_activity_at ?? null)}</p>
          <h3 className="mb-2 text-vx-body font-semibold text-vx-ink">Activity breakdown</h3>
          {(stats?.by_verb ?? []).length === 0 ? (
            <p className="text-vx-body text-vx-ink-2">No recorded activity yet.</p>
          ) : (
            <div className="space-y-1.5">
              {stats!.by_verb.map((v) => (
                <div key={v.verb} className="flex items-center justify-between text-vx-body">
                  <span className="font-mono text-vx-label text-vx-ink-2">{v.verb}</span>
                  <span className="font-mono font-semibold tabular-nums text-vx-ink">{v.count}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="mt-8 border-t border-vx-line pt-6">
        <AssignedProjects member={member} />
      </div>
    </VxDrawer>
  );
}

function AssignedProjects({ member }: { member: TeamMember }) {
  const { data: projects } = useProjects();
  const { data: assignments, isLoading } = useMemberAssignments(member.id);
  const assignProject = useAssignProject(member.id);
  const updateAssignment = useUpdateAssignment(member.id);
  const removeAssignment = useRemoveAssignment(member.id);

  const assignedIds = new Set((assignments ?? []).map((a) => a.project_id));
  const availableProjects = (projects ?? []).filter((p) => !assignedIds.has(p.id));
  const totalPct = (assignments ?? []).reduce((sum, a) => sum + Number(a.planned_pct), 0);

  const [projectId, setProjectId] = useState('');
  const [pct, setPct] = useState(20);

  return (
    <div>
      <h3 className="mb-2 flex items-center gap-1.5 text-vx-body font-semibold text-vx-ink">
        <Briefcase className="h-4 w-4 text-vx-ink-2" aria-hidden="true" /> Assigned projects
      </h3>

      {isLoading ? (
        <p className="text-vx-body text-vx-ink-2">Loading…</p>
      ) : (assignments ?? []).length === 0 ? (
        <p className="mb-3 text-vx-body text-vx-ink-2">No projects assigned yet.</p>
      ) : (
        <div className="mb-3 space-y-2">
          {(assignments ?? []).map((a) => {
            const project = (projects ?? []).find((p) => p.id === a.project_id);
            return (
              <div key={a.id} className="flex items-center gap-2 text-vx-body">
                <span className="flex-1 truncate text-vx-ink">{project?.name ?? a.project_id}</span>
                <div className="flex items-center gap-1">
                  <Target className="h-3.5 w-3.5 text-vx-ink-3" aria-hidden="true" />
                  <input
                    aria-label={`Planned percentage for ${project?.name ?? a.project_id}`}
                    type="number"
                    min={0}
                    max={100}
                    defaultValue={a.planned_pct}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isNaN(v) && v !== Number(a.planned_pct)) {
                        updateAssignment.mutate({ assignmentId: a.id, planned_pct: v });
                      }
                    }}
                    className="w-16 rounded-vx-sm border border-vx-line-strong bg-vx-surface px-1.5 py-1 text-vx-label text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                  />
                  <span className="text-vx-label text-vx-ink-2">%</span>
                </div>
                <button
                  type="button"
                  aria-label={`Unassign ${project?.name ?? a.project_id}`}
                  onClick={() => removeAssignment.mutate(a.id)}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-vx-sm text-vx-ink-2 hover:bg-vx-risk-r-bg hover:text-vx-risk-r-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
          {totalPct > 100 && (
            <p className="rounded-vx-sm bg-vx-risk-a-bg px-2.5 py-1.5 text-vx-label text-vx-risk-a-fg">
              Planned time totals {totalPct}% of the workday across assigned projects.
            </p>
          )}
        </div>
      )}

      {availableProjects.length > 0 && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <VxSelect
              aria-label="Project to assign"
              size="md"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Assign a project…</option>
              {availableProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </VxSelect>
          </div>
          <input
            aria-label="Planned workday percentage"
            type="number"
            min={0}
            max={100}
            value={pct}
            onChange={(e) => setPct(Number(e.target.value))}
            className="h-8 w-16 rounded-vx-md border border-vx-line-strong bg-vx-surface px-2 text-vx-body text-vx-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent"
          />
          <VxButton
            type="button"
            variant="primary"
            size="md"
            disabled={!projectId}
            loading={assignProject.isPending}
            onClick={() => { assignProject.mutate({ project_id: projectId, planned_pct: pct }); setProjectId(''); setPct(20); }}
          >
            Assign
          </VxButton>
        </div>
      )}
    </div>
  );
}
