'use client';

// Admin-only settings card: visibility into every installed plugin (builtin,
// company, ai, marketplace) with origin/version/update-available state, plus
// uninstall (blocked with the backend's exact in-use count — D-08) and
// upgrade (gated behind an explicit re-confirmation dialog when the
// declared action set changed — D-04). Mirrors AiProviderCard.tsx's
// saas-card shape and admin gate exactly.

import { useState } from 'react';
import {
  Puzzle, Loader2, Trash2, RefreshCw, AlertTriangle, CheckCircle2, ShieldCheck, Send, Download,
} from 'lucide-react';
import { ApiError } from '@vectra/api-client';
import { useAuth } from '@/context/AuthContext';
import {
  useListInstalls, useUninstallPluginInstall, useUpgradePluginInstall, useGrantCapabilities,
  useSubmitForReview, useAvailablePlugins, useInstallFromCatalog,
} from '@/lib/hooks/usePluginInstalls';
import { useSyncStatus } from '@/lib/hooks/usePluginReview';
import { needsGrantCapabilities } from '@/lib/miniProgram/plugins/grantEligibility';
import type { InstalledPlugin, AvailablePlugin } from '@/lib/api/plugins.api';

// Local per-component color map — this codebase's convention is a small
// tone map per component rather than a shared constants module (mirrors
// DynamicBlockView.tsx's BADGE_TONE).
const ORIGIN_TONE: Record<InstalledPlugin['origin'], string> = {
  builtin: 'bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-300',
  company: 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
  ai: 'bg-violet-50 text-violet-700 dark:bg-violet-900/20 dark:text-violet-400',
  marketplace: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400',
};

// D-05/MKT-01's publish-lifecycle status badge tones — exact reuse of
// ORIGIN_TONE's per-component tone-map convention.
const STATUS_TONE: Record<InstalledPlugin['pinned_version_status'], string> = {
  draft: 'bg-gray-100 text-gray-600',
  submitted: 'bg-blue-50 text-blue-700',
  published: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-600',
  revoked: 'bg-amber-50 text-amber-700',
};

function errMsg(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return fallback;
}

export default function InstalledPluginsCard() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data: installs, isLoading } = useListInstalls();
  const uninstall = useUninstallPluginInstall();
  const upgrade = useUpgradePluginInstall();
  const grantCapabilities = useGrantCapabilities();
  const submitForReview = useSubmitForReview();
  const { data: lastSyncedAt } = useSyncStatus();
  const { data: available } = useAvailablePlugins();
  const installFromCatalog = useInstallFromCatalog();

  // Per-row inline state: uninstall error text, and the upgrade confirm flow.
  const [uninstallErrors, setUninstallErrors] = useState<Record<string, string>>({});
  const [confirmUpgrade, setConfirmUpgrade] = useState<{
    installId: string; version: string; actionKinds: string[];
  } | null>(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  // AIP-03 grant-capabilities confirm flow — same two-step consent pattern
  // as upgrade, but the eligible action set is already fully known from
  // needsGrantCapabilities()'s check, so there's no ambiguous "did the
  // action set change" question to probe first; the first click opens the
  // confirm panel directly.
  const [confirmGrant, setConfirmGrant] = useState<{
    installId: string; actionKinds: string[];
  } | null>(null);
  const [grantError, setGrantError] = useState<string | null>(null);
  // D-05's submit-for-review confirm flow — same two-step consent pattern as
  // grant, opening the confirm panel on first click with no network call yet.
  const [confirmSubmit, setConfirmSubmit] = useState<{ installId: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // D-06's install-from-catalog confirm flow — same two-step consent pattern
  // as grant/submit, keyed by the catalog row's own `id` (never `plugin_id`,
  // which is ambiguous once cross-company rows are visible).
  const [confirmInstall, setConfirmInstall] = useState<{
    versionId: string; title: string; version: string; actionKinds: string[];
  } | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  if (!isAdmin) return null;

  const onUninstall = (install: InstalledPlugin) => {
    setUninstallErrors((prev) => ({ ...prev, [install.install_id]: '' }));
    uninstall.mutate(install.install_id, {
      onError: (e) => {
        setUninstallErrors((prev) => ({
          ...prev,
          [install.install_id]: errMsg(e, 'Uninstall failed'),
        }));
      },
    });
  };

  // Two-step optimistic-then-confirm upgrade flow: the UI cannot know ahead
  // of time whether the target version's declared action set changed
  // without attempting the call, so the first attempt never sends a
  // guessed confirmed_action_kinds. If the backend signals a changed set
  // (D-04), we surface exactly the list it declares and require an
  // explicit second click before any grant change lands. A fully explicit
  // "preview the target manifest before ever calling upgrade" flow is an
  // equally valid alternative — this is the pragmatic MVP for this phase.
  const onUpgradeClick = (install: InstalledPlugin) => {
    const version = install.update_available_version;
    if (!version) return;
    setUpgradeError(null);
    upgrade.mutate(
      { installId: install.install_id, version },
      {
        onError: (e) => {
          // WR-04: branch on the backend's structured `code`, never on the
          // human-readable message text (which is not a documented,
          // stable contract — see plugins.service.ts::upgrade()'s
          // 'action_set_changed' AppError).
          if (e instanceof ApiError && e.code === 'action_set_changed') {
            // Must use the exact declared set the backend just computed for
            // the TARGET version (e.details.declared) — install.manifest is
            // the CURRENTLY installed version's manifest, which is exactly
            // the stale data this confirm step exists to warn about. If the
            // structured field is ever absent, surface an error rather than
            // silently showing the wrong (old) capability list.
            const fromServer = (e.details as { declared?: unknown } | undefined)?.declared;
            if (Array.isArray(fromServer)) {
              setConfirmUpgrade({ installId: install.install_id, version, actionKinds: fromServer as string[] });
            } else {
              setUpgradeError("Couldn't determine the new version's capabilities — try again");
            }
          } else {
            setUpgradeError(errMsg(e, 'Upgrade failed'));
          }
        },
      },
    );
  };

  const onConfirmUpgrade = () => {
    if (!confirmUpgrade) return;
    upgrade.mutate(
      {
        installId: confirmUpgrade.installId,
        version: confirmUpgrade.version,
        confirmedActionKinds: confirmUpgrade.actionKinds,
      },
      {
        onSuccess: () => setConfirmUpgrade(null),
        onError: (e) => setUpgradeError(errMsg(e, 'Upgrade failed')),
      },
    );
  };

  // Opens the confirm panel for an AI-authored install's declared-but-
  // ungranted action(s). No network call yet — grantCapabilities() itself
  // takes no request body and re-derives the grant set server-side (D-10),
  // so this click only surfaces what will be granted for human review.
  const onGrantClick = (install: InstalledPlugin) => {
    const declared = install.manifest.durableAction ? [install.manifest.durableAction.kind] : [];
    setGrantError(null);
    setConfirmGrant({ installId: install.install_id, actionKinds: declared });
  };

  const onConfirmGrant = () => {
    if (!confirmGrant) return;
    grantCapabilities.mutate(confirmGrant.installId, {
      onSuccess: () => setConfirmGrant(null),
      onError: (e) => setGrantError(errMsg(e, 'Grant failed')),
    });
  };

  // Opens the submit-for-review confirm panel. No network call yet — mirrors
  // onGrantClick's pattern of surfacing intent before acting.
  const onSubmitClick = (install: InstalledPlugin) => {
    setSubmitError(null);
    setConfirmSubmit({ installId: install.install_id });
  };

  const onConfirmSubmit = () => {
    if (!confirmSubmit) return;
    submitForReview.mutate(confirmSubmit.installId, {
      onSuccess: () => setConfirmSubmit(null),
      onError: (e) => setSubmitError(errMsg(e, 'Submit failed')),
    });
  };

  // D-06: only OTHER companies' approved+published plugins the current
  // company hasn't already installed — own-company published rows are
  // excluded since the publishing company already has its own install row
  // pointing at the same version, visible in the list above.
  const installedPluginIds = new Set((installs ?? []).map((i) => i.plugin_id));
  const catalogEntries = (available ?? []).filter(
    (p) => p.origin === 'marketplace'
      && p.publisher_company_id !== user?.company_id
      && !installedPluginIds.has(p.plugin_id),
  );

  // Opens the install confirm panel only, no network call yet — mirrors
  // onGrantClick's/onSubmitClick's pattern, using this file's own
  // established manifest.durableAction derivation (see onGrantClick) to
  // compute the declared action list D-08 requires disclosing before install.
  const onInstallClick = (p: AvailablePlugin) => {
    setInstallError(null);
    setConfirmInstall({
      versionId: p.id,
      title: p.manifest.title,
      version: p.version,
      actionKinds: p.manifest.durableAction ? [p.manifest.durableAction.kind] : [],
    });
  };

  const onConfirmInstall = () => {
    if (!confirmInstall) return;
    installFromCatalog.mutate(
      { versionId: confirmInstall.versionId, confirmedActionKinds: confirmInstall.actionKinds },
      {
        onSuccess: () => setConfirmInstall(null),
        onError: (e) => setInstallError(errMsg(e, 'Install failed')),
      },
    );
  };

  return (
    <div className="saas-card">
      <h3 className="text-lg font-bold flex items-center gap-2 mb-2 dark:text-white">
        <Puzzle size={20} className="text-primary-500" /> Installed Plugins
      </h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 border-b pb-4 dark:border-dark-border border-gray-100">
        Every plugin block installed for this company — builtin, AI-authored, or from another
        company via the marketplace. Uninstalling a plugin still in use by a program is blocked
        until usages are removed; upgrading to a version with new declared capabilities requires
        explicit confirmation.
      </p>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
      ) : (
        <div className="space-y-3">
          {(installs ?? []).map((install) => (
            <div key={install.install_id} className="rounded-xl border-2 border-gray-200 dark:border-dark-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-gray-900 dark:text-white truncate">{install.manifest.title}</span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${ORIGIN_TONE[install.origin]}`}>
                    {install.origin}
                  </span>
                  <span className="text-xs text-gray-400 font-mono">v{install.pinned_version}</span>
                  {install.origin !== 'builtin' && (
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${STATUS_TONE[install.pinned_version_status]}`}>
                      {install.pinned_version_status}
                    </span>
                  )}
                  {install.pinned_version_status === 'revoked' ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
                      Revoked{install.revoked_reason ? `: ${install.revoked_reason}` : ''}
                    </span>
                  ) : install.update_available_version && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
                      Update to {install.update_available_version} available
                    </span>
                  )}
                  {install.origin === 'marketplace' && lastSyncedAt && (
                    <span className="text-xs text-gray-400">Synced {new Date(lastSyncedAt).toLocaleDateString()}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {install.origin !== 'builtin' && install.pinned_version_status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => onSubmitClick(install)}
                      disabled={submitForReview.isPending}
                      className="saas-button bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" /> Submit for marketplace
                    </button>
                  )}
                  {install.update_available_version && (
                    <button
                      type="button"
                      onClick={() => onUpgradeClick(install)}
                      disabled={upgrade.isPending}
                      className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      {upgrade.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Upgrade
                    </button>
                  )}
                  {needsGrantCapabilities(install) && (
                    <button
                      type="button"
                      onClick={() => onGrantClick(install)}
                      disabled={grantCapabilities.isPending}
                      className="saas-button bg-violet-50 dark:bg-violet-900/20 text-violet-700 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      {grantCapabilities.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />} Grant capabilities
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onUninstall(install)}
                    disabled={uninstall.isPending}
                    className="saas-button bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                  >
                    {uninstall.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Uninstall
                  </button>
                </div>
              </div>

              {uninstallErrors[install.install_id] && (
                <p className="mt-2 text-xs text-red-500 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {uninstallErrors[install.install_id]}
                </p>
              )}

              {confirmUpgrade?.installId === install.install_id && (
                <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-3">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Upgrading to v{confirmUpgrade.version} changes this plugin&rsquo;s capabilities
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
                    This version declares the following action(s) — confirm to grant them:
                  </p>
                  <ul className="text-xs font-mono text-amber-800 dark:text-amber-300 mb-3 list-disc list-inside">
                    {confirmUpgrade.actionKinds.length > 0
                      ? confirmUpgrade.actionKinds.map((kind) => <li key={kind}>{kind}</li>)
                      : <li>(no durable actions declared)</li>}
                  </ul>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onConfirmUpgrade}
                      disabled={upgrade.isPending}
                      className="saas-button bg-primary-600 hover:bg-primary-500 text-white inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      {upgrade.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Confirm and upgrade
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUpgrade(null)}
                      className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 !py-1.5 !px-3 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {confirmGrant?.installId === install.install_id && (
                <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-3">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Granting capabilities to this AI-authored plugin
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
                    This plugin declares the following action(s) — confirm to grant them:
                  </p>
                  <ul className="text-xs font-mono text-amber-800 dark:text-amber-300 mb-3 list-disc list-inside">
                    {confirmGrant.actionKinds.length > 0
                      ? confirmGrant.actionKinds.map((kind) => <li key={kind}>{kind}</li>)
                      : <li>(no durable actions declared)</li>}
                  </ul>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onConfirmGrant}
                      disabled={grantCapabilities.isPending}
                      className="saas-button bg-primary-600 hover:bg-primary-500 text-white inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      {grantCapabilities.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Confirm and grant
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmGrant(null)}
                      className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 !py-1.5 !px-3 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {confirmSubmit?.installId === install.install_id && (
                <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-3">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Submit for cross-company marketplace review
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 mb-3">
                    This version will be reviewed before it&rsquo;s visible to other companies. A patch release with no new declared actions may be approved automatically.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onConfirmSubmit}
                      disabled={submitForReview.isPending}
                      className="saas-button bg-primary-600 hover:bg-primary-500 text-white inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      {submitForReview.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Confirm and submit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(null)}
                      className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 !py-1.5 !px-3 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {(installs ?? []).length === 0 && (
            <p className="text-sm text-gray-400">No plugins installed.</p>
          )}

          {upgradeError && (
            <p className="text-xs text-red-500 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {upgradeError}
            </p>
          )}

          {grantError && (
            <p className="text-xs text-red-500 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {grantError}
            </p>
          )}

          {submitError && (
            <p className="text-xs text-red-500 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {submitError}
            </p>
          )}

          {catalogEntries.length > 0 && (
            <>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-white mt-6 mb-2">
                Available from other companies
              </h4>
              {catalogEntries.map((p) => (
                <div key={p.id} className="rounded-xl border-2 border-gray-200 dark:border-dark-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-gray-900 dark:text-white truncate">{p.manifest.title}</span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${ORIGIN_TONE.marketplace}`}>
                        marketplace
                      </span>
                      <span className="font-mono text-xs text-gray-400">v{p.version}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => onInstallClick(p)}
                        disabled={installFromCatalog.isPending}
                        className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                      >
                        {installFromCatalog.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Install
                      </button>
                    </div>
                  </div>

                  {confirmInstall?.versionId === p.id && (
                    <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-3">
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Install this marketplace plugin?
                      </p>
                      <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
                        This plugin grants the actions listed below to your company once installed — the same confirmation required for any company-authored or AI-authored plugin.
                      </p>
                      <ul className="text-xs font-mono text-amber-800 dark:text-amber-300 mb-3 list-disc list-inside">
                        {confirmInstall.actionKinds.length > 0
                          ? confirmInstall.actionKinds.map((kind) => <li key={kind}>{kind}</li>)
                          : <li>(none)</li>}
                      </ul>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onConfirmInstall}
                          disabled={installFromCatalog.isPending}
                          className="saas-button bg-primary-600 hover:bg-primary-500 text-white inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                        >
                          {installFromCatalog.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Confirm and install
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmInstall(null)}
                          className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 !py-1.5 !px-3 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {installError && (
                <p className="text-xs text-red-500 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {installError}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
