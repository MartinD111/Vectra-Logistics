'use client';

import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { VxButton, VxDrawer, VxSheet, VxTabs } from '@vectra/ui';
import type { ClientDashboardProjection } from '@/lib/api/crm.api';
import { ClientCreditOverview, EmailEvidence, LoadEvidence } from './ClientEvidence';

export interface ClientRiskDrawerProps {
  client: ClientDashboardProjection | null;
  open: boolean;
  slug: string;
  onClose: () => void;
}

interface ClientPanelProps {
  client: ClientDashboardProjection;
  slug: string;
  onClose: () => void;
  mobile: boolean;
}

function ClientPanel({ client, slug, onClose, mobile }: ClientPanelProps) {
  const [tab, setTab] = useState('overview');
  const { id, name } = client.client;
  const fullPageHref = `/w/${encodeURIComponent(slug)}/clients/${encodeURIComponent(id)}`;
  const content = (
    <div className="min-w-0 text-vx-ink [overflow-wrap:anywhere]">
      {mobile && (
        <VxButton variant="ghost" onClick={onClose} className="!absolute right-2 top-2 min-h-11">
          Close
        </VxButton>
      )}
      <VxTabs
        aria-label="Client evidence"
        idBase={`client-${id}`}
        value={tab}
        onValueChange={setTab}
        className="[&_[role=tab]]:min-h-11 [&_[role=tab]]:flex-1 [&_[role=tab]]:justify-center [&_[role=tablist]]:flex-wrap [&_[role=tabpanel]]:pt-4"
        tabs={[
          { id: 'overview', label: 'Overview', panel: <ClientCreditOverview client={client} /> },
          { id: 'emails', label: 'Emails', panel: <EmailEvidence clientId={id} /> },
          { id: 'loads', label: 'Loads', panel: <LoadEvidence clientId={id} /> },
        ]}
      />
      <a href={fullPageHref} target="_blank" rel="noopener noreferrer"
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-vx-sm text-vx-body font-semibold text-vx-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-vx-accent">
        Open full page <span className="sr-only">(opens in a new tab)</span>
        <ExternalLink size={15} aria-hidden="true" />
      </a>
    </div>
  );

  return mobile ? (
    <VxSheet open onClose={onClose} title={name}
      className="max-h-[90dvh] [overflow-wrap:anywhere] [&_h2]:line-clamp-2 [&_h2]:min-h-12 [&_h2]:shrink-0 [&_h2]:pr-20">
      {content}
    </VxSheet>
  ) : (
    <VxDrawer open onClose={onClose} title={name} width="md"
      className="[overflow-wrap:anywhere] [&_h2]:min-w-0 [&_h2]:line-clamp-2">
      {content}
    </VxDrawer>
  );
}

export function ClientRiskDrawer({ client, open, slug, onClose }: ClientRiskDrawerProps) {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  if (!open || !client) return null;
  return <ClientPanel key={`${slug}:${client.client.id}`} client={client} slug={slug} onClose={onClose} mobile={mobile} />;
}
