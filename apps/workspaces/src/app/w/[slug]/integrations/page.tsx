'use client';

import { useState, type ComponentType } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Satellite,
  Package,
  Map,
  FileText,
  Layers,
  Zap,
  Radio,
  KeyRound,
  Lock,
  CheckCircle2,
  Clock,
  Wrench,
  Server,
} from 'lucide-react';
import { VxBadge, VxButton, VxCard, VxTabs } from '@vectra/ui';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import OutlookCard from '@/components/integrations/OutlookCard';
import ConnectorCard from '@/components/integrations/ConnectorCard';
import SpotExchangeCard from '@/components/integrations/SpotExchangeCard';

// ─── Types ───────────────────────────────────────────────────────────────────

type AuthType = 'oauth2' | 'apikey' | 'open' | 'apikey-oauth';
type StatusType = 'coming-soon' | 'planned';

interface Integration {
  name: string;
  description: string;
  authType: AuthType;
  status: StatusType;
}

interface TabCategory {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  description: string;
  useCase?: string;
  dataFields?: string[];
  integrations: Integration[];
}

interface ArchitectureItem {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
}

// ─── Static Data ─────────────────────────────────────────────────────────────

const TAB_CATEGORIES: TabCategory[] = [
  {
    id: 'telematics',
    label: 'Fleet Telematics',
    icon: Satellite,
    description: 'Real-time truck tracking. Data feeds directly into My Fleet module.',
    useCase:
      'truck tracking · capacity prediction · empty truck detection · automatic load suggestions',
    dataFields: ['truck ID', 'GPS location', 'speed', 'trip status', 'driver status'],
    integrations: [
      {
        name: 'Samsara',
        description: 'GPS tracking, driver behavior, ELD compliance',
        authType: 'apikey',
        status: 'coming-soon',
      },
      {
        name: 'Geotab',
        description: 'Fleet management and telematics platform',
        authType: 'oauth2',
        status: 'coming-soon',
      },
      {
        name: 'Webfleet',
        description: "TomTom's fleet management solution",
        authType: 'apikey',
        status: 'coming-soon',
      },
      {
        name: 'Wialon',
        description: 'Advanced GPS monitoring platform',
        authType: 'apikey',
        status: 'coming-soon',
      },
    ],
  },
  {
    id: 'tms',
    label: 'Transport Management',
    icon: Package,
    description:
      'Sync shipments, dispatch data, and fleet assignments with external TMS platforms.',
    integrations: [
      {
        name: 'Transporeon',
        description: "Europe's leading transport procurement platform",
        authType: 'oauth2',
        status: 'coming-soon',
      },
      {
        name: 'Alpega TMS',
        description: 'End-to-end transport management',
        authType: 'apikey',
        status: 'coming-soon',
      },
      {
        name: 'McLeod Software',
        description: 'Trucking and logistics management',
        authType: 'apikey',
        status: 'coming-soon',
      },
      {
        name: 'Custom Dispatch System',
        description: 'Connect any dispatch system via REST API',
        authType: 'apikey-oauth',
        status: 'planned',
      },
    ],
  },
  {
    id: 'maps',
    label: 'Maps & Navigation',
    icon: Map,
    description:
      'Route calculation, distance, toll estimation and truck restriction detection.',
    integrations: [
      {
        name: 'Google Maps Platform',
        description: 'Industry-standard geocoding and routing',
        authType: 'apikey',
        status: 'coming-soon',
      },
      {
        name: 'HERE Maps API',
        description: 'Truck-specific routing with restriction awareness',
        authType: 'apikey',
        status: 'coming-soon',
      },
      {
        name: 'OpenStreetMap / OSRM',
        description: 'Open-source map fallback with no licensing costs',
        authType: 'open',
        status: 'planned',
      },
    ],
  },
  {
    id: 'documents',
    label: 'Documents & Logistics',
    icon: FileText,
    description: 'Automated document generation and verification.',
    integrations: [
      {
        name: 'eCMR Providers',
        description: 'Electronic CMR document generation and exchange',
        authType: 'oauth2',
        status: 'planned',
      },
      {
        name: 'Customs Systems',
        description: 'Integration with national customs documentation systems',
        authType: 'apikey',
        status: 'planned',
      },
      {
        name: 'Invoice Automation',
        description: 'Connect with accounting systems for automated invoicing',
        authType: 'oauth2',
        status: 'planned',
      },
    ],
  },
];

const ARCHITECTURE_ITEMS: ArchitectureItem[] = [
  {
    icon: Layers,
    title: 'Integration Service Layer',
    description:
      'Modular adapter pattern. Each integration implements a standard interface.',
  },
  {
    icon: Zap,
    title: 'Event Processing System',
    description: 'Async event queue for processing incoming webhook payloads.',
  },
  {
    icon: Radio,
    title: 'Webhook Handlers',
    description: 'Receive real-time push notifications from external systems.',
  },
  {
    icon: KeyRound,
    title: 'API Credential Manager',
    description: 'Encrypted storage for API keys and OAuth tokens per company.',
  },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

function AuthBadge({ type }: { type: AuthType }) {
  if (type === 'oauth2') {
    return (
      <VxBadge className="border border-vx-line bg-vx-st-assigned-bg text-vx-st-assigned-fg">
        OAuth 2.0
      </VxBadge>
    );
  }
  if (type === 'open') {
    return (
      <VxBadge className="border border-vx-line bg-vx-risk-g-bg text-vx-risk-g-fg">
        None (Open)
      </VxBadge>
    );
  }
  if (type === 'apikey-oauth') {
    return (
      <VxBadge variant="neutral" className="border border-vx-line">
        API Key / OAuth
      </VxBadge>
    );
  }
  return (
    <VxBadge variant="neutral" className="border border-vx-line">
      API Key
    </VxBadge>
  );
}

function StatusBadge({ status }: { status: StatusType }) {
  if (status === 'coming-soon') {
    return (
      <VxBadge className="gap-1 border border-vx-line bg-vx-risk-a-bg text-vx-risk-a-fg">
        <Clock className="h-3 w-3" aria-hidden="true" />
        Coming Soon
      </VxBadge>
    );
  }
  return (
    <VxBadge className="gap-1 border border-vx-line bg-vx-st-open-bg text-vx-st-open-fg">
      <Wrench className="h-3 w-3" aria-hidden="true" />
      Planned
    </VxBadge>
  );
}

function IntegrationCard({ integration }: { integration: Integration }) {
  return (
    <VxCard variant="raised" className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-vx-heading font-semibold leading-snug text-vx-ink">
            {integration.name}
          </h3>
          <p className="mt-1 text-vx-body leading-relaxed text-vx-ink-2">
            {integration.description}
          </p>
        </div>
        <VxBadge variant="neutral" className="shrink-0 border border-vx-line uppercase tracking-wider text-vx-ink-2">
          REST API
        </VxBadge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <AuthBadge type={integration.authType} />
        <StatusBadge status={integration.status} />
      </div>

      <VxButton
        type="button"
        variant="secondary"
        size="lg"
        disabled
        leftIcon={<Lock className="h-3.5 w-3.5" />}
        className="mt-auto w-full"
      >
        Configure
      </VxButton>
    </VxCard>
  );
}

function ArchitectureCard({ item }: { item: ArchitectureItem }) {
  const Icon = item.icon;
  return (
    <VxCard variant="flat" className="flex flex-col gap-4 bg-vx-surface-2 transition-colors hover:border-vx-line-strong">
      <div className="flex h-10 w-10 items-center justify-center rounded-vx-md border border-vx-line bg-vx-surface text-vx-accent">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <h3 className="text-vx-body font-semibold leading-snug text-vx-ink">{item.title}</h3>
        <p className="mt-1.5 text-vx-label leading-relaxed text-vx-ink-2">{item.description}</p>
      </div>
    </VxCard>
  );
}

// ─── Page Component ───────────────────────────────────────────────────────────

export default function IntegrationsPage() {
  const [activeTabId, setActiveTabId] = useState<string>('telematics');
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const aiSettingsHref = rawSlug && isValidSlug(rawSlug)
    ? buildWsHref(rawSlug, '/settings?tab=ai')
    : `/w/${encodeURIComponent(rawSlug ?? '')}/settings?tab=ai`;

  return (
    <div className="min-h-[calc(100dvh-60px)] bg-vx-canvas pb-20 text-vx-ink">
      <div className="mx-auto max-w-7xl px-4 py-8 animate-vx-fade-in lg:px-8">

        {/* ── Header ── */}
        <header className="mb-10 flex flex-col items-start justify-between gap-4 border-b border-vx-line pb-6 md:flex-row md:items-center">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <h1 className="text-vx-display font-semibold tracking-tight text-vx-ink">
                Integrations <span className="text-vx-accent">Hub</span>
              </h1>
              <VxBadge className="gap-1.5 rounded-vx-full border border-vx-line bg-vx-risk-g-bg px-3 py-1 text-vx-risk-g-fg">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Infrastructure Ready
              </VxBadge>
            </div>
            <p className="max-w-2xl text-vx-body leading-relaxed text-vx-ink-2">
              Connect VECTRA with external systems. All integrations are modular and can be
              added independently.
            </p>
          </div>
        </header>

        {/* ── AI provider credentials ── */}
        <VxCard
          variant="raised"
          className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div className="rounded-vx-md border border-vx-line bg-vx-accent-soft p-2.5 text-vx-accent">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-vx-heading font-semibold text-vx-ink">AI provider API key</h2>
              <p className="mt-1 text-vx-body text-vx-ink-2">
                Configure OpenAI, Gemini, or a local model for Vectra AI features.
              </p>
            </div>
          </div>
          <Link
            href={aiSettingsHref}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent sm:w-auto"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" /> Configure AI provider
          </Link>
        </VxCard>

        {/* ── Live connections ── */}
        <OutlookCard />
        <ConnectorCard connectorId="test-connector" />
        <ConnectorCard connectorId="gmail" />

        {/* ── Spot Market Freight Exchanges ── */}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-vx-heading font-semibold text-vx-ink">
                <Server className="h-5 w-5 text-vx-accent" aria-hidden="true" />
                Spot Freight Exchanges
              </h2>
              <p className="text-vx-label text-vx-ink-2">
                Multi-tenant encrypted API connectors for European spot exchanges (Timocom, Transporeon).
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <SpotExchangeCard provider="timocom" />
            <SpotExchangeCard provider="transporeon" />
          </div>
        </section>

        {/* ── Integration Categories (VxTabs) ── */}
        <VxTabs
          aria-label="Integration categories"
          variant="underline"
          value={activeTabId}
          onValueChange={setActiveTabId}
          className="[&_[role=tablist]]:flex-wrap [&_[role=tab]]:min-h-11 [&_[role=tab]]:px-4 [&_[role=tabpanel]]:pt-7"
          tabs={TAB_CATEGORIES.map((category) => {
            const CategoryIcon = category.icon;
            return {
              id: category.id,
              label: category.label,
              panel: (
                <div className="animate-vx-fade-in">
                  <div className="mb-7 flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 shrink-0 rounded-vx-md border border-vx-line bg-vx-accent-soft p-2 text-vx-accent">
                        <CategoryIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <p className="pt-1 text-vx-body font-semibold leading-relaxed text-vx-ink">
                        {category.description}
                      </p>
                    </div>

                    {category.useCase && (
                      <div className="flex w-max max-w-full items-center gap-2.5 rounded-vx-md border border-vx-line bg-vx-accent-soft px-4 py-2.5">
                        <span className="h-2 w-2 shrink-0 animate-vx-pulse rounded-vx-full bg-vx-accent" aria-hidden="true" />
                        <span className="text-vx-label font-semibold leading-relaxed text-vx-ink">
                          {category.useCase}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mb-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                    {category.integrations.map((integration) => (
                      <IntegrationCard key={integration.name} integration={integration} />
                    ))}
                  </div>

                  {category.dataFields && (
                    <VxCard padding="md" className="flex flex-wrap items-center gap-2">
                      <span className="mr-1 text-vx-label font-semibold uppercase tracking-wider text-vx-ink-3">
                        Data Fields
                      </span>
                      <span className="mr-1 text-vx-label text-vx-ink-3">·</span>
                      {category.dataFields.map((field) => (
                        <VxBadge key={field} variant="neutral" className="gap-1.5 border border-vx-line px-3 py-1">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-vx-full bg-vx-accent" aria-hidden="true" />
                          {field}
                        </VxBadge>
                      ))}
                    </VxCard>
                  )}
                </div>
              ),
            };
          })}
        />

        {/* ── System Architecture Section ── */}
        <section className="mt-16">
          <div className="mb-6 flex items-start justify-between border-b border-vx-line pb-5">
            <div>
              <h2 className="text-vx-heading font-semibold tracking-tight text-vx-ink">
                System Architecture
              </h2>
              <p className="mt-1 text-vx-body text-vx-ink-2">
                Infrastructure layers that power the Integrations Hub.
              </p>
            </div>
            <VxBadge variant="neutral" className="mt-1 hidden gap-1.5 border border-vx-line px-3 py-1 sm:inline-flex">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Backend Layer
            </VxBadge>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ARCHITECTURE_ITEMS.map((item) => (
              <ArchitectureCard key={item.title} item={item} />
            ))}
          </div>

          <p className="mt-6 text-center text-vx-label text-vx-ink-3">
            All integration adapters communicate through the internal VECTRA event bus — no
            direct service coupling.
          </p>
        </section>

      </div>
    </div>
  );
}
