'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { VxEmptyState } from '@vectra/ui';
import { ClientCreditOverview, EmailEvidence, LoadEvidence } from '@/components/crm/ClientEvidence';
import { useClientDashboard } from '@/lib/hooks/useCrm';
import { useTeam } from '@/lib/hooks/useTeam';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const panel = 'min-w-0 space-y-3 rounded-vx-lg border border-vx-line bg-vx-surface p-4 sm:p-5';
const heading = 'text-vx-heading font-semibold text-vx-ink';

/** Read-only detail and drawer share the same server evidence. */
export default function ClientPage() {
  const { slug, clientId } = useParams<{ slug: string; clientId: string }>();
  const client = useClientDashboard(clientId);
  const { data: members } = useTeam();

  const resolveOwner = (ownerId: string | null): string => {
    if (!ownerId) return 'Unassigned';
    const member = members?.find((m) => m.id === ownerId);
    if (member) {
      const full = `${member.first_name} ${member.last_name}`.trim();
      return full || member.email || 'Assigned';
    }
    return UUID_RE.test(ownerId) ? 'Assigned' : ownerId;
  };

  return (
    <div className="workspace-dashboard mx-auto w-full min-w-0 max-w-5xl space-y-5 px-4 py-6 text-vx-ink [overflow-wrap:anywhere] lg:px-8">
      <Link href={`/w/${encodeURIComponent(slug)}/clients`}
        className="inline-flex min-h-11 items-center gap-2 rounded-vx-sm text-vx-body font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent">
        <span aria-hidden="true">←</span> Back to clients
      </Link>
      {client.isLoading ? (
        <p role="status" className="py-4 text-vx-body text-vx-ink-2">Loading client.</p>
      ) : client.isError || !client.data ? (
        <VxEmptyState variant="error" title="Client could not load"
          body="The client may not belong to this workspace or is no longer available."
          onRetry={() => void client.refetch()} />
      ) : (
        <>
          <header>
            <p className="text-vx-label font-semibold uppercase tracking-wide text-vx-ink-2">CRM client</p>
            <h1 className="text-vx-display font-semibold">{client.data.client.name}</h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">
              {[client.data.client.country, client.data.client.vat_id].filter(Boolean).join(' · ')}
            </p>
          </header>
          <div className={panel}>
            <ClientCreditOverview client={client.data} />
            <dl className="grid gap-3 border-t border-vx-line pt-4 sm:grid-cols-2">
              <div>
                <dt className="text-vx-label text-vx-ink-2">Email</dt>
                <dd className="text-vx-body font-semibold">{client.data.client.email ?? 'Not recorded'}</dd>
              </div>
              <div>
                <dt className="text-vx-label text-vx-ink-2">Responsible employee</dt>
                <dd className="text-vx-body font-semibold">{resolveOwner(client.data.client.responsible_employee_id)}</dd>
              </div>
            </dl>
          </div>
          <section aria-labelledby="client-emails" className={panel}>
            <h2 id="client-emails" className={heading}>Emails</h2>
            <EmailEvidence clientId={clientId} />
          </section>
          <section aria-labelledby="client-loads" className={panel}>
            <h2 id="client-loads" className={heading}>Loads</h2>
            <LoadEvidence clientId={clientId} />
          </section>
        </>
      )}
    </div>
  );
}
