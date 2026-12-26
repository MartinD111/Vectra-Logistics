'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, Loader2, Mail, Settings2 } from 'lucide-react';
import { resolveLocale } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import { useCurrentWorkspace, useUpdateWorkspaceSettings } from '@/lib/hooks/useTenantWorkspace';
import { useInviteMember, useInvitations, useResendInvitation, useRevokeInvitation, useTeam } from '@/lib/hooks/useTeam';
import type { TeamMemberRole, TeamRoleLabel } from '@/lib/api/team.api';
import AiProviderCard from '@/components/settings/AiProviderCard';

const MODULES = [['records', 'CRM'], ['fleet', 'Fleet'], ['programs', 'Programs'], ['automations', 'Automations'], ['documents', 'Documents'], ['marketplace', 'Marketplace'], ['metrics', 'Metrics'], ['dispatch', 'Dispatch'], ['templates', 'Templates']] as const;
type Tab = 'general' | 'modules' | 'team' | 'integrations' | 'ai';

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
  useEffect(() => { if (new URLSearchParams(window.location.search).get('tab') === 'ai') setTab('ai'); }, []);
  if (isLoading) return <div className="saas-card flex gap-2 text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading settings…</div>;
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <div className="mb-7">
        <h1 className="text-2xl font-bold dark:text-white">Workspace settings</h1>
        <p className="text-sm text-slate-500 mt-1">Configure this workspace. Changes are visible to everyone in your company.</p>
      </div>
      <div className="flex flex-col md:flex-row gap-6">
        <nav role="tablist" aria-label="Workspace settings sections" className="md:w-44 flex md:flex-col overflow-x-auto gap-1 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-700 pb-2 md:pb-0 md:pr-4">
          {tabs.map((item, idx) => (
            <button
              role="tab"
              tabIndex={tab === item.id ? 0 : -1}
              aria-selected={tab === item.id}
              aria-controls={`${item.id}-panel`}
              id={`${item.id}-tab`}
              key={item.id}
              onClick={() => setTab(item.id)}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
              className={`text-left whitespace-nowrap px-3 py-2 rounded-lg text-sm font-semibold ${tab === item.id ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:text-primary-300' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="flex-1 min-w-0">
          {tab === 'general' && (
            <section role="tabpanel" id="general-panel" aria-labelledby="general-tab" className="saas-card space-y-5">
              <div>
                <h2 className="font-bold dark:text-white">General</h2>
                <p className="text-sm text-slate-500">Name, header branding, language, and currency defaults.</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {([['name', 'Workspace name'], ['header_title', 'Header title'], ['logo_url', 'Logo URL']] as const).map(([key, label]) => (
                  <label key={key} className={key === 'logo_url' ? 'sm:col-span-2' : ''}>
                    <span className="label-xs">{label}</span>
                    <input aria-label={label} disabled={!isAdmin} className="saas-input" value={form[key]} onChange={(e) => setForm((value) => ({ ...value, [key]: e.target.value }))} />
                  </label>
                ))}
                <label>
                  <span className="label-xs">Language</span>
                  <select aria-label="Language" disabled={!isAdmin} className="saas-input" value={form.locale} onChange={(e) => setForm((value) => ({ ...value, locale: e.target.value }))}>
                    <option value="en">English</option>
                    <option value="sl">Slovenian (Slovenščina)</option>
                    <option value="de">German (falls back to English)</option>
                  </select>
                  {form.locale === 'de' && (
                    <span className="mt-1 block text-xs text-slate-500">German UI copy is not available yet; interface text falls back to English.</span>
                  )}
                </label>
                <label>
                  <span className="label-xs">Currency</span>
                  <select aria-label="Currency" disabled={!isAdmin} className="saas-input" value={form.currency} onChange={(e) => setForm((value) => ({ ...value, currency: e.target.value }))}>
                    <option value="EUR">EUR — Euro</option>
                    <option value="USD">USD — US Dollar</option>
                    <option value="GBP">GBP — British Pound</option>
                  </select>
                </label>
              </div>
              {isAdmin ? (
                <div className="space-y-2">
                  <div className="flex gap-3 items-center">
                    <button disabled={update.isPending} onClick={saveGeneral} className="saas-button">
                      {update.isPending && <Loader2 className="w-4 h-4 animate-spin inline mr-2" />}Save settings
                    </button>
                    {saved && <span role="status" className="text-sm text-primary-600 inline-flex items-center gap-1"><Check className="w-4 h-4" />Saved</span>}
                  </div>
                  {update.isError && (
                    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                      {update.error instanceof Error ? update.error.message : 'Settings could not be saved. Please try again.'}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">You have read-only access to workspace settings.</p>
              )}
            </section>
          )}
          {tab === 'modules' && (
            <section role="tabpanel" id="modules-panel" aria-labelledby="modules-tab" className="saas-card">
              <h2 className="font-bold dark:text-white">Modules</h2>
              <p className="text-sm text-slate-500 mb-5">Controls navigation discovery only. It does not delete data or change anyone’s permissions.</p>
              <div className="divide-y dark:divide-slate-700">
                {MODULES.map(([key, label]) => {
                  const on = workspace.enabled_modules.includes(key);
                  return (
                    <div key={key} className="flex py-3 items-center justify-between gap-4">
                      <div>
                        <p className="font-medium dark:text-white">{label}</p>
                        <p className="text-xs text-slate-500">{on ? 'Shown in workspace navigation' : 'Hidden from workspace navigation'}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`${on ? 'Hide' : 'Show'} ${label} module`}
                        disabled={!isAdmin || update.isPending}
                        onClick={() => toggleModule(key)}
                        aria-pressed={on}
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors disabled:opacity-50 ${on ? 'bg-primary-600' : 'bg-slate-300 dark:bg-slate-600'}`}
                      >
                        <span className={`block bg-white rounded-full w-5 h-5 transition-transform ${on ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
              {update.isError && <p role="alert" className="mt-3 text-sm text-red-600">The module change could not be saved; the previous state remains active.</p>}
            </section>
          )}
          {tab === 'team' && (
            <section role="tabpanel" id="team-panel" aria-labelledby="team-tab" className="space-y-5">
              <div className="saas-card">
                <h2 className="font-bold dark:text-white">Team</h2>
                <p className="text-sm text-slate-500 mb-4">{members.length} active member{members.length === 1 ? '' : 's'}. Members are added only after they accept an invitation.</p>
                {isAdmin && (
                  <form
                    className="grid md:grid-cols-4 gap-3"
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
                    <input
                      required
                      type="email"
                      aria-label="Colleague email address"
                      className="saas-input md:col-span-2"
                      placeholder="colleague@company.com"
                      value={inviteForm.email}
                      onChange={(e) => {
                        if (inviteSentTo) setInviteSentTo(null);
                        setInviteForm((v) => ({ ...v, email: e.target.value }));
                      }}
                    />
                    <select aria-label="Operational role label" className="saas-input" value={inviteForm.role_label} onChange={(e) => setInviteForm((v) => ({ ...v, role_label: e.target.value as TeamRoleLabel }))}>
                      <option>Admin</option>
                      <option>Dispatcher</option>
                      <option>Forwarder</option>
                      <option>Fleet Manager</option>
                      <option>Finance</option>
                      <option>Driver</option>
                      <option>Viewer</option>
                    </select>
                    <select aria-label="Access role" className="saas-input" value={inviteForm.role} onChange={(e) => setInviteForm((v) => ({ ...v, role: e.target.value as TeamMemberRole }))}>
                      <option value="dispatcher">Dispatcher</option>
                      <option value="logist">Logist</option>
                      <option value="finance">Finance</option>
                      <option value="driver">Driver (PWA)</option>
                      <option value="viewer">Viewer (read-only)</option>
                      <option value="admin">Admin</option>
                      <option value="carrier">Carrier (legacy)</option>
                      <option value="shipper">Shipper (legacy)</option>
                    </select>
                    <button disabled={invite.isPending} className="saas-button md:col-span-4">
                      {invite.isPending ? <Loader2 className="inline w-4 h-4 mr-2 animate-spin" /> : <Mail className="inline w-4 h-4 mr-2" />}
                      Send invitation
                    </button>
                  </form>
                )}
                {inviteSentTo && !invite.isError && (
                  <p role="status" className="mt-3 text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <Check className="w-4 h-4" /> Invitation sent to {inviteSentTo}.
                  </p>
                )}
                {invite.isError && (
                  <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                    {invite.error instanceof Error ? invite.error.message : 'Could not send invitation. Please try again.'}
                  </p>
                )}
                <p className="text-xs text-slate-500 mt-3">Access role enforces API permissions (for example Finance billing approval, Driver PWA-only access, and Viewer read-only access).</p>
              </div>
              <div className="saas-card">
                <h3 className="font-bold dark:text-white mb-3">Invitations</h3>
                <div className="space-y-2">
                  {invitations.length === 0 ? (
                    <p className="text-sm text-slate-500">No invitations yet.</p>
                  ) : (
                    invitations.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                        <div>
                          <p className="font-medium text-sm dark:text-white">{item.email} <span className="text-slate-500">· {item.role_label ?? item.role}</span></p>
                          <p className="text-xs text-slate-500">{item.status} · delivery {item.delivery_status}</p>
                        </div>
                        {isAdmin && item.status === 'pending' && (
                          <div className="flex gap-2">
                            <button type="button" onClick={() => resend.mutate(item.id)} className="text-xs text-primary-600">Resend</button>
                            <button type="button" onClick={() => revoke.mutate(item.id)} className="text-xs text-red-600">Revoke</button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
                {(resend.isError || revoke.isError) && (
                  <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                    {inviteActionError instanceof Error ? inviteActionError.message : 'Could not update invitation. Please try again.'}
                  </p>
                )}
              </div>
            </section>
          )}
          {tab === 'integrations' && (
            <section role="tabpanel" id="integrations-panel" aria-labelledby="integrations-tab" className="saas-card">
              <div className="flex gap-3">
                <Settings2 className="w-5 h-5 text-primary-600" />
                <div>
                  <h2 className="font-bold dark:text-white">Integrations</h2>
                  <p className="text-sm text-slate-500">Mailbox and connector status are managed through the integrations workspace. AI provider credentials are configured in the AI tab.</p>
                </div>
              </div>
              <Link href={`/w/${workspace.slug}/integrations`} className="mt-5 saas-button inline-flex items-center">
                Open integrations <ChevronRight className="w-4 h-4 ml-1" />
              </Link>
              <div className="mt-5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 text-sm">
                <p className="font-medium dark:text-white">Outlook</p>
                <p className="text-slate-500">Used for invitation delivery and email history. Connection state and latest sync evidence appear in Integrations.</p>
              </div>
            </section>
          )}
          {tab === 'ai' && (
            <section role="tabpanel" id="ai-panel" aria-labelledby="ai-tab">
              {isAdmin ? (
                <AiProviderCard />
              ) : (
                <div className="saas-card">
                  <h2 className="font-bold dark:text-white">AI Assistant</h2>
                  <p className="text-sm text-slate-500 mt-2">Only a workspace administrator can add or change AI provider API keys. Ask your workspace administrator to configure this setting.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
