'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, Loader2, Mail, Settings2, Users } from 'lucide-react';
import {
  VxBadge, VxButton, VxCard, VxEmptyState, VxInput, VxSelect, VxSwitch, resolveLocale,
} from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useCurrentWorkspace, useUpdateWorkspaceSettings } from '@/lib/hooks/useTenantWorkspace';
import { useInviteMember, useInvitations, useResendInvitation, useRevokeInvitation, useTeam } from '@/lib/hooks/useTeam';
import { buildWsHref } from '@/lib/shell/wsPath';
import type { TeamMemberRole, TeamRoleLabel } from '@/lib/api/team.api';
import AiProviderCard from '@/components/settings/AiProviderCard';

const MODULES = [['records', 'CRM'], ['fleet', 'Fleet'], ['programs', 'Programs'], ['automations', 'Automations'], ['documents', 'Documents'], ['marketplace', 'Marketplace'], ['metrics', 'Metrics'], ['dispatch', 'Dispatch'], ['templates', 'Templates']] as const;
type Tab = 'general' | 'modules' | 'team' | 'integrations' | 'ai';
const VALID_TABS: readonly Tab[] = ['general', 'modules', 'team', 'integrations', 'ai'];

const VX_LOCALE_STORAGE_KEY = 'vectra:locale';
const VX_LOCALE_CHANGE_EVENT = 'vectra:locale-change';

export function applyWorkspaceLocale(rawLocale: string | undefined) {
  const resolved = resolveLocale(rawLocale);
  if (typeof window === 'undefined') return resolved;
  try {
    window.localStorage?.setItem(VX_LOCALE_STORAGE_KEY, resolved);
  } catch {
    // Ignore storage access failures in restricted browser contexts.
  }
  window.document?.documentElement?.setAttribute('lang', resolved);
  window.document?.documentElement?.setAttribute('data-vx-locale', resolved);
  window.dispatchEvent(new CustomEvent(VX_LOCALE_CHANGE_EVENT, { detail: resolved }));
  return resolved;
}

export default function SettingsWorkspace() {
  const { user } = useAuth();
  const { data: workspace, isLoading } = useCurrentWorkspace();
  const update = useUpdateWorkspaceSettings(workspace?.id ?? '');
  const { data: members = [] } = useTeam();
  const { data: invitations = [] } = useInvitations();
  const invite = useInviteMember();
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();
  const [tab, setTab] = useState<Tab>('general');
  const [saved, setSaved] = useState(false);
  const [inviteSentTo, setInviteSentTo] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', header_title: '', logo_url: '', locale: 'en', currency: 'EUR' });
  const [inviteForm, setInviteForm] = useState<{ email: string; role: TeamMemberRole; role_label: TeamRoleLabel }>({ email: '', role: 'dispatcher', role_label: 'Dispatcher' });
  const isAdmin = user?.role === 'admin';
  useEffect(() => {
    if (!workspace) return;
    setForm({
      name: workspace.name,
      header_title: workspace.header_title ?? '',
      logo_url: workspace.logo_url ?? '',
      locale: workspace.locale ?? 'en',
      currency: workspace.currency ?? 'EUR',
    });
    applyWorkspaceLocale(workspace.locale);
  }, [workspace]);
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param && VALID_TABS.includes(param as Tab)) {
      setTab(param as Tab);
    }
  }, []);
  if (isLoading) {
    return (
      <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas px-4 py-8 text-vx-ink sm:px-6">
        <div className="mx-auto max-w-6xl">
          <VxCard role="status" className="flex items-center gap-2 text-vx-body text-vx-ink-2">
            <Loader2 className="h-4 w-4 animate-vx-spin" aria-hidden="true" /> Loading settings…
          </VxCard>
        </div>
      </div>
    );
  }
  if (!workspace) return null;
  const saveGeneral = async () => {
    try {
      await update.mutateAsync({ ...form, header_title: form.header_title || null, logo_url: form.logo_url || null });
      applyWorkspaceLocale(form.locale);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } catch {
      // Surfaced via update.isError
    }
  };
  const toggleModule = async (module: string) => { const enabled = new Set(workspace.enabled_modules); enabled.has(module) ? enabled.delete(module) : enabled.add(module); await update.mutateAsync({ enabled_modules: [...enabled] }); };
  const tabs: { id: Tab; label: string }[] = [{ id: 'general', label: 'General' }, { id: 'modules', label: 'Modules' }, { id: 'team', label: 'Team' }, { id: 'integrations', label: 'Integrations' }, { id: 'ai', label: 'AI' }];
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIdx = (idx + 1) % tabs.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    const nextId = tabs[nextIdx].id;
    setTab(nextId);
    window.requestAnimationFrame(() => document.getElementById(`${nextId}-tab`)?.focus());
  };
  const inviteActionError = resend.error ?? revoke.error;
  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-7">
          <h1 className="text-vx-display font-semibold text-vx-ink">Workspace settings</h1>
          <p className="mt-1 text-vx-body text-vx-ink-2">Configure this workspace. Changes are visible to everyone in your company.</p>
        </div>
        <div className="flex flex-col gap-6 md:flex-row">
          <nav role="tablist" aria-label="Workspace settings sections" className="flex gap-1 overflow-x-auto border-b border-vx-line pb-2 md:w-48 md:flex-col md:border-b-0 md:border-r md:pb-0 md:pr-4">
            {tabs.map((item, idx) => (
              <button
                type="button"
                role="tab"
                tabIndex={tab === item.id ? 0 : -1}
                aria-selected={tab === item.id}
                aria-controls={`${item.id}-panel`}
                id={`${item.id}-tab`}
                key={item.id}
                onClick={() => setTab(item.id)}
                onKeyDown={(e) => onTabKeyDown(e, idx)}
                className={`min-h-10 whitespace-nowrap rounded-vx-md px-3 py-2 text-left text-vx-body font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent ${tab === item.id ? 'bg-vx-accent-soft text-vx-accent' : 'text-vx-ink-2 hover:bg-vx-surface-2 hover:text-vx-ink'}`}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1">
            {tab === 'general' && (
              <section role="tabpanel" id="general-panel" aria-labelledby="general-tab">
                <VxCard variant="raised" className="space-y-5">
                  <div>
                    <h2 className="text-vx-heading font-semibold text-vx-ink">General</h2>
                    <p className="mt-1 text-vx-body text-vx-ink-2">Name, header branding, language, and currency defaults.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {([['name', 'Workspace name'], ['header_title', 'Header title'], ['logo_url', 'Logo URL']] as const).map(([key, label]) => (
                      <div key={key} className={key === 'logo_url' ? 'sm:col-span-2' : ''}>
                        <VxInput
                          label={label}
                          size="lg"
                          disabled={!isAdmin}
                          value={form[key]}
                          onChange={(e) => setForm((value) => ({ ...value, [key]: e.target.value }))}
                        />
                      </div>
                    ))}
                    <div>
                      <VxSelect
                        label="Language"
                        size="lg"
                        disabled={!isAdmin}
                        value={form.locale}
                        hint={form.locale === 'de' ? 'German UI copy is not available yet; interface text falls back to English.' : undefined}
                        onChange={(e) => setForm((value) => ({ ...value, locale: e.target.value }))}
                      >
                        <option value="en">English</option>
                        <option value="sl">Slovenian (Slovenščina)</option>
                        <option value="de">German (falls back to English)</option>
                      </VxSelect>
                    </div>
                    <div>
                      <VxSelect
                        label="Currency"
                        size="lg"
                        disabled={!isAdmin}
                        value={form.currency}
                        onChange={(e) => setForm((value) => ({ ...value, currency: e.target.value }))}
                      >
                        <option value="EUR">EUR — Euro</option>
                        <option value="USD">USD — US Dollar</option>
                        <option value="GBP">GBP — British Pound</option>
                      </VxSelect>
                    </div>
                  </div>
                  {isAdmin ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <VxButton type="button" variant="primary" size="lg" loading={update.isPending} onClick={saveGeneral}>
                          Save settings
                        </VxButton>
                        {saved && (
                          <span role="status" className="inline-flex items-center gap-1 text-vx-body font-semibold text-vx-risk-g-fg">
                            <Check className="h-4 w-4" aria-hidden="true" />Saved
                          </span>
                        )}
                      </div>
                      {update.isError && (
                        <p role="alert" className="rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
                          {update.error instanceof Error ? update.error.message : 'Settings could not be saved. Please try again.'}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-vx-body text-vx-ink-2">You have read-only access to workspace settings.</p>
                  )}
                </VxCard>
              </section>
            )}
            {tab === 'modules' && (
              <section role="tabpanel" id="modules-panel" aria-labelledby="modules-tab">
                <VxCard variant="raised">
                  <h2 className="text-vx-heading font-semibold text-vx-ink">Modules</h2>
                  <p className="mt-1 mb-5 text-vx-body text-vx-ink-2">Controls navigation discovery only. It does not delete data or change anyone’s permissions.</p>
                  <div className="divide-y divide-vx-line">
                    {MODULES.map(([key, label]) => {
                      const on = workspace.enabled_modules.includes(key);
                      return (
                        <div key={key} className="flex items-center justify-between gap-4 py-3">
                          <div>
                            <p className="text-vx-body font-semibold text-vx-ink">{label}</p>
                            <p className="text-vx-label text-vx-ink-2">{on ? 'Shown in workspace navigation' : 'Hidden from workspace navigation'}</p>
                          </div>
                          <VxSwitch
                            aria-label={`${on ? 'Hide' : 'Show'} ${label} module`}
                            checked={on}
                            disabled={!isAdmin || update.isPending}
                            onCheckedChange={() => toggleModule(key)}
                          />
                        </div>
                      );
                    })}
                  </div>
                  {update.isError && (
                    <p role="alert" className="mt-3 rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
                      The module change could not be saved; the previous state remains active.
                    </p>
                  )}
                </VxCard>
              </section>
            )}
            {tab === 'team' && (
              <section role="tabpanel" id="team-panel" aria-labelledby="team-tab" className="space-y-5">
                <VxCard variant="raised">
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-vx-heading font-semibold text-vx-ink">Team</h2>
                      <p className="mt-1 text-vx-body text-vx-ink-2">{members.length} active member{members.length === 1 ? '' : 's'}. Members are added only after they accept an invitation.</p>
                    </div>
                    <Link
                      href={buildWsHref(workspace.slug, '/team')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-label font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" /> Manage team &amp; KPIs
                    </Link>
                  </div>
                  {isAdmin && (
                    <form
                      className="grid gap-3 md:grid-cols-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const targetEmail = inviteForm.email.trim();
                        setInviteSentTo(null);
                        invite.mutate(inviteForm, {
                          onSuccess: (created) => {
                            setInviteSentTo(created?.email ?? targetEmail);
                            setInviteForm((v) => ({ ...v, email: '' }));
                          },
                        });
                      }}
                    >
                      <div className="md:col-span-2">
                        <VxInput
                          required
                          type="email"
                          size="lg"
                          aria-label="Colleague email address"
                          placeholder="colleague@company.com"
                          value={inviteForm.email}
                          onChange={(e) => {
                            if (inviteSentTo) setInviteSentTo(null);
                            setInviteForm((v) => ({ ...v, email: e.target.value }));
                          }}
                        />
                      </div>
                      <VxSelect
                        size="lg"
                        aria-label="Operational role label"
                        value={inviteForm.role_label}
                        onChange={(e) => setInviteForm((v) => ({ ...v, role_label: e.target.value as TeamRoleLabel }))}
                      >
                        <option>Admin</option>
                        <option>Dispatcher</option>
                        <option>Forwarder</option>
                        <option>Fleet Manager</option>
                        <option>Finance</option>
                        <option>Driver</option>
                        <option>Viewer</option>
                      </VxSelect>
                      <VxSelect
                        size="lg"
                        aria-label="Access role"
                        value={inviteForm.role}
                        onChange={(e) => setInviteForm((v) => ({ ...v, role: e.target.value as TeamMemberRole }))}
                      >
                        <option value="dispatcher">Dispatcher</option>
                        <option value="logist">Logist</option>
                        <option value="finance">Finance</option>
                        <option value="driver">Driver (PWA)</option>
                        <option value="viewer">Viewer (read-only)</option>
                        <option value="admin">Admin</option>
                        <option value="carrier">Carrier (legacy)</option>
                        <option value="shipper">Shipper (legacy)</option>
                      </VxSelect>
                      <div className="md:col-span-4">
                        <VxButton
                          type="submit"
                          variant="primary"
                          size="lg"
                          loading={invite.isPending}
                          leftIcon={<Mail className="h-4 w-4" />}
                          className="w-full"
                        >
                          Send invitation
                        </VxButton>
                      </div>
                    </form>
                  )}
                  {inviteSentTo && !invite.isError && (
                    <p role="status" className="mt-3 flex items-center gap-1.5 rounded-vx-md bg-vx-risk-g-bg px-3 py-2 text-vx-body text-vx-risk-g-fg">
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> Invitation sent to {inviteSentTo}.
                    </p>
                  )}
                  {invite.isError && (
                    <p role="alert" className="mt-3 rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
                      {invite.error instanceof Error ? invite.error.message : 'Could not send invitation. Please try again.'}
                    </p>
                  )}
                  <p className="mt-3 text-vx-label text-vx-ink-2">Access role enforces API permissions (for example Finance billing approval, Driver PWA-only access, and Viewer read-only access).</p>
                </VxCard>
                <VxCard variant="raised">
                  <h3 className="mb-3 text-vx-heading font-semibold text-vx-ink">Invitations</h3>
                  <div className="space-y-2">
                    {invitations.length === 0 ? (
                      <VxEmptyState
                        variant="empty"
                        className="py-8"
                        title="No invitations yet"
                        body="Sent invitations will appear here until they are accepted or revoked."
                      />
                    ) : (
                      invitations.map((item) => (
                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-vx-md border border-vx-line bg-vx-surface-2 p-3">
                          <div className="min-w-0">
                            <p className="text-vx-body font-medium text-vx-ink">
                              {item.email} <span className="text-vx-ink-2">· {item.role_label ?? item.role}</span>
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-vx-label text-vx-ink-2">
                              <VxBadge variant={item.status === 'pending' ? 'accent' : 'neutral'}>{item.status}</VxBadge>
                              <span>delivery {item.delivery_status}</span>
                            </div>
                          </div>
                          {isAdmin && item.status === 'pending' && (
                            <div className="flex items-center gap-2">
                              <VxButton type="button" size="sm" variant="secondary" onClick={() => resend.mutate(item.id)}>Resend</VxButton>
                              <VxButton type="button" size="sm" variant="danger" onClick={() => revoke.mutate(item.id)}>Revoke</VxButton>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  {(resend.isError || revoke.isError) && (
                    <p role="alert" className="mt-3 rounded-vx-md bg-vx-risk-r-bg px-3 py-2 text-vx-body text-vx-risk-r-fg">
                      {inviteActionError instanceof Error ? inviteActionError.message : 'Could not update invitation. Please try again.'}
                    </p>
                  )}
                </VxCard>
              </section>
            )}
            {tab === 'integrations' && (
              <section role="tabpanel" id="integrations-panel" aria-labelledby="integrations-tab">
                <VxCard variant="raised">
                  <div className="flex gap-3">
                    <Settings2 className="mt-0.5 h-5 w-5 shrink-0 text-vx-accent" aria-hidden="true" />
                    <div>
                      <h2 className="text-vx-heading font-semibold text-vx-ink">Integrations</h2>
                      <p className="mt-1 text-vx-body text-vx-ink-2">Mailbox and connector status are managed through the integrations workspace. AI provider credentials are configured in the AI tab.</p>
                    </div>
                  </div>
                  <Link href={`/w/${workspace.slug}/integrations`} className="mt-5 inline-flex h-10 items-center gap-1 rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent">
                    Open integrations <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <div className="mt-5 rounded-vx-md border border-vx-line bg-vx-surface-2 p-4 text-vx-body">
                    <p className="font-semibold text-vx-ink">Outlook</p>
                    <p className="mt-1 text-vx-ink-2">Used for invitation delivery and email history. Connection state and latest sync evidence appear in Integrations.</p>
                  </div>
                </VxCard>
              </section>
            )}
            {tab === 'ai' && (
              <section role="tabpanel" id="ai-panel" aria-labelledby="ai-tab">
                {isAdmin ? (
                  <AiProviderCard />
                ) : (
                  <VxCard variant="raised">
                    <h2 className="text-vx-heading font-semibold text-vx-ink">AI Assistant</h2>
                    <p className="mt-2 text-vx-body text-vx-ink-2">Only a workspace administrator can add or change AI provider API keys. Ask your workspace administrator to configure this setting.</p>
                  </VxCard>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
