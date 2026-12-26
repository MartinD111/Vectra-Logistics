'use client';

// Reviewer-only surface for MKT-02 (review gate) and MKT-04 (reject/revoke):
// a single page listing cross-company submissions pending review
// (approve/reject) and already-published versions available for revocation.

import { useState } from 'react';
import {
  Loader2, AlertTriangle, CheckCircle2, XCircle, ShieldAlert,
} from 'lucide-react';
import { ApiError } from '@vectra/api-client';
import { VxBadge, VxButton, VxCard, VxEmptyState } from '@vectra/ui';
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
  submitted: 'bg-vx-st-assigned-bg text-vx-st-assigned-fg',
  published: 'bg-vx-risk-g-bg text-vx-risk-g-fg',
  revoked: 'bg-vx-risk-a-bg text-vx-risk-a-fg',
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
      <VxCard variant="raised">
        <VxEmptyState
          variant="empty"
          icon={<ShieldAlert className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
          title="You don’t have marketplace reviewer access."
          body="Ask an operator to add your email to the MARKETPLACE_REVIEWERS allow-list."
        />
      </VxCard>
    );
  }

  const hasOtherError = (queueError && !(queueError instanceof ApiError && queueError.status === 403))
    || (catalogError && !(catalogError instanceof ApiError && catalogError.status === 403));

  if (hasOtherError) {
    return (
      <VxCard variant="raised">
        <VxEmptyState
          variant="error"
          title="Couldn’t load the review queue"
          body="Check your connection and try again."
          onRetry={() => { void refetchQueue(); void refetchCatalog(); }}
        />
      </VxCard>
    );
  }

  const isLoading = (queueLoading || catalogLoading) && !queueError && !catalogError;

  if (isLoading) {
    return (
      <VxCard variant="raised">
        <div role="status" className="flex items-center gap-2 text-vx-body text-vx-ink-2">
          <Loader2 className="h-4 w-4 animate-vx-spin" aria-hidden="true" /> Loading…
        </div>
      </VxCard>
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
      <VxCard variant="raised">
        <h3 className="mb-2 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
          <ShieldAlert size={20} className="text-vx-accent" aria-hidden="true" /> Pending Review
        </h3>
        <p className="mb-6 border-b border-vx-line pb-4 text-vx-body text-vx-ink-2">
          Cross-company marketplace submissions awaiting approval. Approve publishes the version
          immediately; rejecting requires an explanation the publisher will see.
        </p>

        {(queue ?? []).length === 0 ? (
          <VxEmptyState
            variant="empty"
            title="No submissions waiting for review"
            body="New cross-company marketplace submissions will appear here for approval."
          />
        ) : (
          <div className="space-y-3">
            {(queue ?? []).map((item) => (
              <div key={item.id} className="rounded-vx-lg border border-vx-line-strong bg-vx-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold text-vx-ink">{item.title}</span>
                    <span className="font-mono text-vx-label text-vx-ink-2">v{item.version}</span>
                    <VxBadge className={STATUS_TONE[item.status] ?? STATUS_TONE.submitted}>
                      {item.status}
                    </VxBadge>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <VxButton
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={approve.isPending}
                      onClick={() => onApprove(item)}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    >
                      Approve &amp; publish
                    </VxButton>
                    <VxButton
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() => setConfirmReject({ versionId: item.id, reason: '' })}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                    >
                      Reject submission
                    </VxButton>
                  </div>
                </div>

                <p className="mt-3 text-vx-label font-semibold text-vx-ink-2">Publisher</p>
                <p className="text-vx-body text-vx-ink">{item.publisher_company_name}</p>

                <p className="mt-3 text-vx-label font-semibold text-vx-ink-2">Declared actions</p>
                <p className="font-mono text-vx-label text-vx-ink">
                  {item.declared_action_kinds.length > 0 ? item.declared_action_kinds.join(', ') : '(none)'}
                </p>

                <p className="mt-3 text-vx-label font-semibold text-vx-ink-2">Manifest</p>
                <pre className="mt-1 max-h-64 overflow-x-auto rounded-vx-md border border-vx-line bg-vx-surface-2 p-3 font-mono text-vx-label text-vx-ink">
                  {JSON.stringify(item.manifest, null, 2)}
                </pre>

                {confirmReject?.versionId === item.id && (
                  <div className="mt-3 rounded-vx-md border border-vx-risk-r-dot bg-vx-risk-r-bg p-3">
                    <textarea
                      aria-label="Rejection reason"
                      className="w-full rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 py-2 text-vx-body text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                      placeholder="Explain why this submission is being rejected (the publisher will see this)."
                      value={confirmReject.reason}
                      onChange={(e) => setConfirmReject({ ...confirmReject, reason: e.target.value })}
                      rows={3}
                    />
                    <div className="mt-2 flex items-center gap-2">
                      <VxButton
                        type="button"
                        size="sm"
                        variant="danger"
                        loading={reject.isPending}
                        disabled={!confirmReject.reason.trim()}
                        onClick={onConfirmReject}
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      >
                        Reject submission
                      </VxButton>
                      <VxButton type="button" size="sm" variant="secondary" onClick={() => setConfirmReject(null)}>
                        Cancel
                      </VxButton>
                    </div>
                  </div>
                )}

                {actionErrors[item.id] && (
                  <p role="alert" className="mt-2 flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {actionErrors[item.id]}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </VxCard>

      {/* Published — Revoke */}
      <VxCard variant="raised">
        <h3 className="mb-2 flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
          <ShieldAlert size={20} className="text-vx-accent" aria-hidden="true" /> Published — Revoke
        </h3>
        <p className="mb-6 border-b border-vx-line pb-4 text-vx-body text-vx-ink-2">
          Already-published cross-company versions. Revoking is permanent — the publisher must
          ship a new version number to resubmit.
        </p>

        {(catalog ?? []).length === 0 ? (
          <VxEmptyState
            variant="empty"
            className="py-8"
            title="No published marketplace versions yet"
            body="Approved marketplace submissions will appear here."
          />
        ) : (
          <div className="space-y-3">
            {(catalog ?? []).map((item) => (
              <div key={item.id} className="rounded-vx-lg border border-vx-line-strong bg-vx-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold text-vx-ink">{item.title}</span>
                    <span className="font-mono text-vx-label text-vx-ink-2">v{item.version}</span>
                    <VxBadge className={STATUS_TONE[item.status] ?? STATUS_TONE.published}>
                      {item.status}
                    </VxBadge>
                  </div>
                  {item.status === 'published' && (
                    <VxButton
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() => setConfirmRevoke({ versionId: item.id, reason: '' })}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                    >
                      Revoke this version
                    </VxButton>
                  )}
                </div>

                <p className="mt-3 text-vx-label font-semibold text-vx-ink-2">Publisher</p>
                <p className="text-vx-body text-vx-ink">{item.publisher_company_name}</p>

                {item.status === 'revoked' && (
                  <p className="mt-3 text-vx-label text-vx-ink-2">
                    {item.review_reason ?? '(no reason recorded)'}
                  </p>
                )}

                {confirmRevoke?.versionId === item.id && (
                  <div className="mt-3 rounded-vx-md border border-vx-risk-a-dot bg-vx-risk-a-bg p-3">
                    <p className="mb-2 text-vx-label text-vx-risk-a-fg">
                      This is permanent. A revoked version can&rsquo;t be resubmitted — the publisher
                      must ship a new version number.
                    </p>
                    <textarea
                      aria-label="Revocation reason"
                      className="w-full rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 py-2 text-vx-body text-vx-ink placeholder:text-vx-ink-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent"
                      placeholder="Explain why this version is being revoked (visible to the publisher and to companies with it installed)."
                      value={confirmRevoke.reason}
                      onChange={(e) => setConfirmRevoke({ ...confirmRevoke, reason: e.target.value })}
                      rows={3}
                    />
                    <div className="mt-2 flex items-center gap-2">
                      <VxButton
                        type="button"
                        size="sm"
                        variant="danger"
                        loading={revoke.isPending}
                        disabled={!confirmRevoke.reason.trim()}
                        onClick={onConfirmRevoke}
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      >
                        Revoke this version
                      </VxButton>
                      <VxButton type="button" size="sm" variant="secondary" onClick={() => setConfirmRevoke(null)}>
                        Cancel
                      </VxButton>
                    </div>
                  </div>
                )}

                {actionErrors[item.id] && (
                  <p role="alert" className="mt-2 flex items-start gap-1.5 text-vx-label text-vx-risk-r-fg">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {actionErrors[item.id]}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </VxCard>
    </div>
  );
}
