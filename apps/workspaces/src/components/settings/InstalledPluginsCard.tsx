'use client';

// Admin-only settings card: visibility into every installed plugin (builtin,
// company, ai, marketplace) with origin/version/update-available state, plus
// uninstall (blocked with the backend's exact in-use count — D-08) and
// upgrade (gated behind an explicit re-confirmation dialog when the
// declared action set changed — D-04).

import { useState } from 'react';
import {
  Puzzle, Loader2, Trash2, RefreshCw, AlertTriangle, CheckCircle2, ShieldCheck, Send, Download,
} from 'lucide-react';
import { ApiError } from '@vectra/api-client';
import { VxBadge, VxButton, VxCard, VxEmptyState } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';
import {
  useListInstalls, useUninstallPluginInstall, useUpgradePluginInstall, useGrantCapabilities,
  useSubmitForReview, useAvailablePlugins, useInstallFromCatalog,
} from '@/lib/hooks/usePluginInstalls';
import { useSyncStatus } from '@/lib/hooks/usePluginReview';
import { needsGrantCapabilities } from '@/lib/miniProgram/plugins/grantEligibility';
import type { InstalledPlugin, AvailablePlugin } from '@/lib/api/plugins.api';

const ORIGIN_TONE: Record<InstalledPlugin['origin'], string> = {
  builtin: 'bg-vx-surface-2 text-vx-ink-2',
  company: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  ai: 'bg-vx-accent-soft text-vx-accent',
  marketplace: 'bg-vx-st-transit-bg text-vx-st-transit-fg',
};

const STATUS_TONE: Record<InstalledPlugin['pinned_version_status'], string> = {
  draft: 'bg-vx-surface-2 text-vx-ink-2',
  submitted: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  published: 'bg-vx-risk-g-bg text-vx-risk-g-fg',
  rejected: 'bg-vx-risk-r-bg text-vx-risk-r-fg',
  revoked: 'bg-vx-risk-a-bg text-vx-risk-a-fg',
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

  const [uninstallErrors, setUninstallErrors] = useState<Record<string, string>>({});
  const [confirmUpgrade, setConfirmUpgrade] = useState<{
    installId: string; version: string; actionKinds: string[];
  } | null>(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [confirmGrant, setConfirmGrant] = useState<{
    installId: string; actionKinds: string[];
  } | null>(null);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState<{ installId: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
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

  const onUpgradeClick = (install: InstalledPlugin) => {
    const version = install.update_available_version;
    if (!version) return;
    setUpgradeError(null);
    upgrade.mutate(
      { installId: install.install_id, version },
      {
        onError: (e) => {
          if (e instanceof ApiError && e.code === 'action_set_changed') {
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

  const installedPluginIds = new Set((installs ?? []).map((i) => i.plugin_id));
  const catalogEntries = (available ?? []).filter(
    (p) => p.origin === 'marketplace'
      && p.publisher_company_id !== user?.company_id
      && !installedPluginIds.has(p.plugin_id),
  );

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
    <VxCard variant="raised">
      <h3 className="mb-2 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
        <Puzzle size={20} className="text-vx-accent" aria-hidden="true" /> Installed Plugins
      </h3>
      <p className="mb-6 border-b border-vx-line pb-4 text-vx-body text-vx-ink-2">
        Every plugin block installed for this company — builtin, AI-authored, or from another
        company via the marketplace. Uninstalling a plugin still in use by a program is blocked
        until usages are removed; upgrading to a version with new declared capabilities requires
        explicit confirmation.
      </p>

      {isLoading ? (
        <div role="status" className="flex items-center gap-2 text-vx-body text-vx-ink-2">
          <Loader2 className="h-4 w-4 animate-vx-spin" aria-hidden="true" /> Loading…
        </div>
      ) : (
        <div className="space-y-3">
          {(installs ?? []).map((install) => (
            <div key={install.install_id} className="rounded-vx-lg border border-vx-line-strong bg-vx-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate font-semibold text-vx-ink">{install.manifest.title}</span>
                  <VxBadge className={ORIGIN_TONE[install.origin]}>{install.origin}</VxBadge>
                  <span className="font-mono text-vx-label text-vx-ink-2">v{install.pinned_version}</span>
                  {install.origin !== 'builtin' && (
                    <VxBadge className={STATUS_TONE[install.pinned_version_status]}>
                      {install.pinned_version_status}
                    </VxBadge>
                  )}
                  {install.pinned_version_status === 'revoked' ? (
                    <VxBadge className="bg-vx-risk-a-bg text-vx-risk-a-fg">
                      Revoked{install.revoked_reason ? `: ${install.revoked_reason}` : ''}
                    </VxBadge>
                  ) : install.update_available_version && (
                    <VxBadge className="bg-vx-risk-a-bg text-vx-risk-a-fg">
                      Update to {install.update_available_version} available
                    </VxBadge>
                  )}
                  {install.origin === 'marketplace' && lastSyncedAt && (
                    <span className="text-vx-label text-vx-ink-2">Synced {new Date(lastSyncedAt).toLocaleDateString()}</span>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {install.origin !== 'builtin' && install.pinned_version_status === 'draft' && (
                    <VxButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => onSubmitClick(install)}
                      disabled={submitForReview.isPending}
                      leftIcon={<Send className="h-3.5 w-3.5" />}
                    >
                      Submit for marketplace
                    </VxButton>
                  )}
                  {install.update_available_version && (
                    <VxButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={upgrade.isPending}
                      onClick={() => onUpgradeClick(install)}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    >
                      Upgrade
                    </VxButton>
                  )}
                  {needsGrantCapabilities(install) && (
                    <VxButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={grantCapabilities.isPending}
                      onClick={() => onGrantClick(install)}
                      leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                    >
                      Grant capabilities
                    </VxButton>
                  )}
                  <VxButton
                    type="button"
                    size="sm"
                    variant="danger"
                    loading={uninstall.isPending}
                    onClick={() => onUninstall(install)}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  >
                    Uninstall
                  </VxButton>
                </div>
              </div>

              {uninstallErrors[install.install_id] && (
                <p role="alert" className="mt-2 flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {uninstallErrors[install.install_id]}
                </p>
              )}

              {confirmUpgrade?.installId === install.install_id && (
                <div className="mt-3 rounded-vx-md border border-vx-risk-a-dot bg-vx-risk-a-bg p-3 text-vx-ink">
                  <p className="mb-1 flex items-center gap-1.5 text-vx-label font-semibold text-vx-risk-a-fg">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Upgrading to v{confirmUpgrade.version} changes this plugin&rsquo;s capabilities
                  </p>
                  <p className="mb-2 text-vx-label text-vx-ink-2">
                    This version declares the following action(s) — confirm to grant them:
                  </p>
                  <ul className="mb-3 list-inside list-disc font-mono text-vx-label text-vx-ink">
                    {confirmUpgrade.actionKinds.length > 0
                      ? confirmUpgrade.actionKinds.map((kind) => <li key={kind}>{kind}</li>)
                      : <li>(no durable actions declared)</li>}
                  </ul>
                  <div className="flex items-center gap-2">
                    <VxButton
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={upgrade.isPending}
                      onClick={onConfirmUpgrade}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    >
                      Confirm and upgrade
                    </VxButton>
                    <VxButton type="button" size="sm" variant="secondary" onClick={() => setConfirmUpgrade(null)}>
                      Cancel
                    </VxButton>
                  </div>
                </div>
              )}

              {confirmGrant?.installId === install.install_id && (
                <div className="mt-3 rounded-vx-md border border-vx-risk-a-dot bg-vx-risk-a-bg p-3 text-vx-ink">
                  <p className="mb-1 flex items-center gap-1.5 text-vx-label font-semibold text-vx-risk-a-fg">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Granting capabilities to this AI-authored plugin
                  </p>
                  <p className="mb-2 text-vx-label text-vx-ink-2">
                    This plugin declares the following action(s) — confirm to grant them:
                  </p>
                  <ul className="mb-3 list-inside list-disc font-mono text-vx-label text-vx-ink">
                    {confirmGrant.actionKinds.length > 0
                      ? confirmGrant.actionKinds.map((kind) => <li key={kind}>{kind}</li>)
                      : <li>(no durable actions declared)</li>}
                  </ul>
                  <div className="flex items-center gap-2">
                    <VxButton
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={grantCapabilities.isPending}
                      onClick={onConfirmGrant}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    >
                      Confirm and grant
                    </VxButton>
                    <VxButton type="button" size="sm" variant="secondary" onClick={() => setConfirmGrant(null)}>
                      Cancel
                    </VxButton>
                  </div>
                </div>
              )}

              {confirmSubmit?.installId === install.install_id && (
                <div className="mt-3 rounded-vx-md border border-vx-risk-a-dot bg-vx-risk-a-bg p-3 text-vx-ink">
                  <p className="mb-1 flex items-center gap-1.5 text-vx-label font-semibold text-vx-risk-a-fg">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Submit for cross-company marketplace review
                  </p>
                  <p className="mb-3 text-vx-label text-vx-ink-2">
                    This version will be reviewed before it&rsquo;s visible to other companies. A patch release with no new declared actions may be approved automatically.
                  </p>
                  <div className="flex items-center gap-2">
                    <VxButton
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={submitForReview.isPending}
                      onClick={onConfirmSubmit}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    >
                      Confirm and submit
                    </VxButton>
                    <VxButton type="button" size="sm" variant="secondary" onClick={() => setConfirmSubmit(null)}>
                      Cancel
                    </VxButton>
                  </div>
                </div>
              )}
            </div>
          ))}

          {(installs ?? []).length === 0 && (
            <VxEmptyState
              variant="empty"
              className="py-8"
              title="No plugins installed"
              body="Installed builtin, company, and marketplace plugins will appear here."
            />
          )}

          {upgradeError && (
            <p role="alert" className="flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {upgradeError}
            </p>
          )}

          {grantError && (
            <p role="alert" className="flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {grantError}
            </p>
          )}

          {submitError && (
            <p role="alert" className="flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {submitError}
            </p>
          )}

          {catalogEntries.length > 0 && (
            <>
              <h4 className="mb-2 mt-6 text-vx-body font-semibold text-vx-ink">
                Available from other companies
              </h4>
              {catalogEntries.map((p) => (
                <div key={p.id} className="rounded-vx-lg border border-vx-line-strong bg-vx-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-semibold text-vx-ink">{p.manifest.title}</span>
                      <VxBadge className={ORIGIN_TONE.marketplace}>marketplace</VxBadge>
                      <span className="font-mono text-vx-label text-vx-ink-2">v{p.version}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <VxButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={installFromCatalog.isPending}
                        onClick={() => onInstallClick(p)}
                        leftIcon={<Download className="h-3.5 w-3.5" />}
                      >
                        Install
                      </VxButton>
                    </div>
                  </div>

                  {confirmInstall?.versionId === p.id && (
                    <div className="mt-3 rounded-vx-md border border-vx-risk-a-dot bg-vx-risk-a-bg p-3 text-vx-ink">
                      <p className="mb-1 flex items-center gap-1.5 text-vx-label font-semibold text-vx-risk-a-fg">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> Install this marketplace plugin?
                      </p>
                      <p className="mb-2 text-vx-label text-vx-ink-2">
                        This plugin grants the actions listed below to your company once installed — the same confirmation required for any company-authored or AI-authored plugin.
                      </p>
                      <ul className="mb-3 list-inside list-disc font-mono text-vx-label text-vx-ink">
                        {confirmInstall.actionKinds.length > 0
                          ? confirmInstall.actionKinds.map((kind) => <li key={kind}>{kind}</li>)
                          : <li>(none)</li>}
                      </ul>
                      <div className="flex items-center gap-2">
                        <VxButton
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={installFromCatalog.isPending}
                          onClick={onConfirmInstall}
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        >
                          Confirm and install
                        </VxButton>
                        <VxButton type="button" size="sm" variant="secondary" onClick={() => setConfirmInstall(null)}>
                          Cancel
                        </VxButton>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {installError && (
                <p role="alert" className="flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {installError}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </VxCard>
  );
}
