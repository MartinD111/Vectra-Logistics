'use client';

// Reviewer-only surface for MKT-02 (review gate) and MKT-04 (reject/revoke):
// a single page listing cross-company submissions pending review
// (approve/reject) and already-published versions available for revocation
// (D-02's "single list+action view" framing). No client-derivable role
// check exists — a non-reviewer's visit degrades to an inline access-denied
// state, since the backend's `requireMarketplaceReviewer` is the only real
// gate. Mirrors InstalledPluginsCard.tsx's saas-card shape, per-row action
// pattern, and errMsg() helper.

import { useState } from 'react';
import {
  Loader2, AlertTriangle, CheckCircle2, XCircle, ShieldAlert, RotateCcw,
} from 'lucide-react';
import { ApiError } from '@vectra/api-client';
import {
  useReviewQueue, usePublishedCatalog, useApproveVersion, useRejectVersion, useRevokeVersion,
} from '@/lib/hooks/usePluginReview';
import type { ReviewQueueItem } from '@/lib/api/plugins.api';

function errMsg(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return fallback;
}

const STATUS_TONE: Record<string, string> = {
  submitted: 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
  published: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400',
  revoked: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
};

export default function MarketplaceReviewQueue() {
  const {
    data: queue, isLoading: queueLoading, error: queueError, refetch: refetchQueue,
  } = useReviewQueue();
  const {
    data: catalog, isLoading: catalogLoading, error: catalogError, refetch: refetchCatalog,
  } = usePublishedCatalog();
  const approve = useApproveVersion();
  const reject = useRejectVersion();
  const revoke = useRevokeVersion();

  const [confirmReject, setConfirmReject] = useState<{ versionId: string; reason: string } | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<{ versionId: string; reason: string } | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});

  const accessDenied = (queueError instanceof ApiError && queueError.status === 403)
    || (catalogError instanceof ApiError && catalogError.status === 403);

  if (accessDenied) {
    return (
      <div className="saas-card">
        <div className="flex flex-col items-center text-center py-8 gap-2">
          <ShieldAlert className="w-8 h-8 text-gray-400" />
          <p className="font-semibold text-gray-700 dark:text-gray-200">
            You don&rsquo;t have marketplace reviewer access.
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Ask an operator to add your email to the MARKETPLACE_REVIEWERS allow-list.
          </p>
        </div>
      </div>
    );
  }

  const hasOtherError = (queueError && !(queueError instanceof ApiError && queueError.status === 403))
    || (catalogError && !(catalogError instanceof ApiError && catalogError.status === 403));

  if (hasOtherError) {
    return (
      <div className="saas-card">
        <div className="flex flex-col items-center text-center py-8 gap-3">
          <AlertTriangle className="w-8 h-8 text-red-400" />
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Couldn&rsquo;t load the review queue. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => { refetchQueue(); refetchCatalog(); }}
            className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      </div>
    );
  }

  const isLoading = (queueLoading || catalogLoading) && !queueError && !catalogError;

  if (isLoading) {
    return (
      <div className="saas-card">
        <div className="flex items-center gap-2 text-sm text-gray-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </div>
      </div>
    );
  }

  const onApprove = (item: ReviewQueueItem) => {
    setActionErrors((prev) => ({ ...prev, [item.id]: '' }));
    approve.mutate(item.id, {
      onError: (e) => setActionErrors((prev) => ({ ...prev, [item.id]: errMsg(e, 'Approve failed') })),
    });
  };

  const onConfirmReject = () => {
    if (!confirmReject) return;
    reject.mutate(
      { versionId: confirmReject.versionId, reason: confirmReject.reason.trim() },
      {
        onSuccess: () => setConfirmReject(null),
        onError: (e) => setActionErrors((prev) => ({
          ...prev, [confirmReject.versionId]: errMsg(e, 'Reject failed'),
        })),
      },
    );
  };

  const onConfirmRevoke = () => {
    if (!confirmRevoke) return;
    revoke.mutate(
      { versionId: confirmRevoke.versionId, reason: confirmRevoke.reason.trim() },
      {
        onSuccess: () => setConfirmRevoke(null),
        onError: (e) => setActionErrors((prev) => ({
          ...prev, [confirmRevoke.versionId]: errMsg(e, 'Revoke failed'),
        })),
      },
    );
  };

  return (
    <div className="space-y-8">
      {/* Pending Review */}
      <div className="saas-card">
        <h3 className="text-lg font-bold flex items-center gap-2 mb-2 dark:text-white">
          <ShieldAlert size={20} className="text-primary-500" /> Pending Review
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 border-b pb-4 dark:border-dark-border border-gray-100">
          Cross-company marketplace submissions awaiting approval. Approve publishes the version
          immediately; rejecting requires an explanation the publisher will see.
        </p>

        {(queue ?? []).length === 0 ? (
          <div className="flex flex-col items-center text-center py-8 gap-2">
            <p className="font-semibold text-gray-700 dark:text-gray-200">
              No submissions waiting for review
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              New cross-company marketplace submissions will appear here for approval.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {(queue ?? []).map((item) => (
              <div key={item.id} className="rounded-xl border-2 border-gray-200 dark:border-dark-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-gray-900 dark:text-white truncate">{item.title}</span>
                    <span className="text-xs text-gray-400 font-mono">v{item.version}</span>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${STATUS_TONE[item.status] ?? STATUS_TONE.submitted}`}>
                      {item.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => onApprove(item)}
                      disabled={approve.isPending}
                      className="saas-button bg-primary-600 hover:bg-primary-500 text-white inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                    >
                      {approve.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Approve & publish
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReject({ versionId: item.id, reason: '' })}
                      className="saas-button bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject submission
                    </button>
                  </div>
                </div>

                <p className="mt-3 text-xs font-semibold text-gray-500 dark:text-gray-400">Publisher</p>
                <p className="text-sm text-gray-700 dark:text-gray-200">{item.publisher_company_name}</p>

                <p className="mt-3 text-xs font-semibold text-gray-500 dark:text-gray-400">Declared actions</p>
                <p className="font-mono text-xs text-gray-700 dark:text-gray-200">
                  {item.declared_action_kinds.length > 0 ? item.declared_action_kinds.join(', ') : '(none)'}
                </p>

                <p className="mt-3 text-xs font-semibold text-gray-500 dark:text-gray-400">Manifest</p>
                <pre className="text-xs bg-slate-50 dark:bg-slate-800 rounded-lg p-3 overflow-x-auto max-h-64">
                  {JSON.stringify(item.manifest, null, 2)}
                </pre>

                {confirmReject?.versionId === item.id && (
                  <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-900/10 p-3">
                    <textarea
                      className="saas-input w-full text-sm"
                      placeholder="Explain why this submission is being rejected (the publisher will see this)."
                      value={confirmReject.reason}
                      onChange={(e) => setConfirmReject({ ...confirmReject, reason: e.target.value })}
                      rows={3}
                    />
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={onConfirmReject}
                        disabled={!confirmReject.reason.trim() || reject.isPending}
                        className="saas-button bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                      >
                        {reject.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />} Reject submission
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReject(null)}
                        className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 !py-1.5 !px-3 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {actionErrors[item.id] && (
                  <p className="mt-2 text-xs text-red-500 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {actionErrors[item.id]}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Published — Revoke */}
      <div className="saas-card">
        <h3 className="text-lg font-bold flex items-center gap-2 mb-2 dark:text-white">
          <ShieldAlert size={20} className="text-primary-500" /> Published — Revoke
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 border-b pb-4 dark:border-dark-border border-gray-100">
          Already-published cross-company versions. Revoking is permanent — the publisher must
          ship a new version number to resubmit.
        </p>

        {(catalog ?? []).length === 0 ? (
          <p className="text-sm text-gray-400">No published marketplace versions yet.</p>
        ) : (
          <div className="space-y-3">
            {(catalog ?? []).map((item) => (
              <div key={item.id} className="rounded-xl border-2 border-gray-200 dark:border-dark-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-gray-900 dark:text-white truncate">{item.title}</span>
                    <span className="text-xs text-gray-400 font-mono">v{item.version}</span>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${STATUS_TONE[item.status] ?? STATUS_TONE.published}`}>
                      {item.status}
                    </span>
                  </div>
                  {item.status === 'published' && (
                    <button
                      type="button"
                      onClick={() => setConfirmRevoke({ versionId: item.id, reason: '' })}
                      className="saas-button bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Revoke this version
                    </button>
                  )}
                </div>

                <p className="mt-3 text-xs font-semibold text-gray-500 dark:text-gray-400">Publisher</p>
                <p className="text-sm text-gray-700 dark:text-gray-200">{item.publisher_company_name}</p>

                {item.status === 'revoked' && (
                  <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                    {item.review_reason ?? '(no reason recorded)'}
                  </p>
                )}

                {confirmRevoke?.versionId === item.id && (
                  <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-3">
                    <p className="text-xs text-amber-700 dark:text-amber-400 mb-2">
                      This is permanent. A revoked version can&rsquo;t be resubmitted — the publisher
                      must ship a new version number.
                    </p>
                    <textarea
                      className="saas-input w-full text-sm"
                      placeholder="Explain why this version is being revoked (visible to the publisher and to companies with it installed)."
                      value={confirmRevoke.reason}
                      onChange={(e) => setConfirmRevoke({ ...confirmRevoke, reason: e.target.value })}
                      rows={3}
                    />
                    <div className="flex items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={onConfirmRevoke}
                        disabled={!confirmRevoke.reason.trim() || revoke.isPending}
                        className="saas-button bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 inline-flex items-center gap-1.5 !py-1.5 !px-3 text-xs disabled:opacity-60"
                      >
                        {revoke.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />} Revoke this version
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevoke(null)}
                        className="saas-button bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 !py-1.5 !px-3 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {actionErrors[item.id] && (
                  <p className="mt-2 text-xs text-red-500 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {actionErrors[item.id]}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
