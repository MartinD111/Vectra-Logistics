'use client';

import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { VxBadge, VxButton, VxCard } from '@vectra/ui';
import { useAuth } from '@/context/AuthContext';

const SUBSCRIBER_FEATURES = [
  'Full CRM credit-risk controls and client oversight',
  'Workflow automations and mini program runner',
  'Priority algorithm matching',
];

const FREE_FEATURES = [
  'Core workspace and project management access',
  'Standard Marketplace access',
];

export default function BillingPage() {
  const { user, isLoading } = useAuth();
  const hasAccount = !isLoading && !!user;
  const isSubscriber = !isLoading && user?.subscription === 'active';
  const currentPlan = isLoading
    ? 'Checking subscription…'
    : !user
      ? 'Sign in to view your plan'
      : isSubscriber
        ? 'Subscriber'
        : 'Free Tier';

  return (
    <div className="min-h-[calc(100vh-80px)] bg-vx-canvas text-vx-ink">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        <header className="flex items-center gap-3 border-b border-vx-line pb-4">
          <CreditCard size={28} className="text-vx-accent shrink-0" aria-hidden="true" />
          <div>
            <h1 className="text-vx-display font-semibold text-vx-ink">Billing &amp; Subscription</h1>
            <p className="mt-1 text-vx-body text-vx-ink-2">Your plan status and available workspace plan details.</p>
          </div>
        </header>

        <VxCard padding="lg" aria-live="polite" className="bg-vx-surface">
          <h2 className="mb-3 text-vx-heading font-semibold text-vx-ink">Current Plan</h2>
          <div className="flex flex-wrap items-center gap-3">
            <VxBadge variant={isSubscriber ? 'accent' : 'neutral'}>{currentPlan}</VxBadge>
            {hasAccount && (
              <span className="text-vx-body text-vx-ink-2">
                Plan changes are not available here yet.
              </span>
            )}
          </div>
        </VxCard>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <VxCard
            padding="lg"
            aria-label="Subscriber plan"
            className={`relative flex flex-col ${isSubscriber ? 'border-vx-accent ring-2 ring-vx-accent' : ''}`}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <ShieldCheck size={32} className="text-vx-accent" aria-hidden="true" />
              {isSubscriber && (
                <VxBadge variant="accent" className="uppercase tracking-wide">
                  Current Plan
                </VxBadge>
              )}
            </div>
            <h2 className="mb-2 text-vx-heading font-semibold text-vx-ink">Subscriber</h2>
            <p className="mb-6 text-vx-body text-vx-ink-2">Full workspace tools for fleet and dispatch operations.</p>
            <div className="mb-1 font-mono text-4xl font-semibold tabular-nums text-vx-ink">3%</div>
            <p className="mb-6 text-vx-label text-vx-ink-2">commission per transport (min 15€)</p>
            <ul className="mb-8 space-y-3">
              {SUBSCRIBER_FEATURES.map((feature) => (
                <li key={feature} className="flex items-center gap-2 text-vx-body text-vx-ink-2">
                  <CheckCircle2 size={16} className="shrink-0 text-vx-accent" aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <VxButton
              variant={isSubscriber ? 'secondary' : 'primary'}
              size="lg"
              disabled
              title="Subscription changes are not available yet"
              className="mt-auto w-full min-h-11"
            >
              {isLoading ? 'Checking…' : isSubscriber ? 'Current Plan' : 'Plan changes unavailable'}
            </VxButton>
          </VxCard>

          <VxCard
            padding="lg"
            aria-label="Free tier plan"
            className={`relative flex flex-col ${hasAccount && !isSubscriber ? 'border-vx-accent ring-2 ring-vx-accent' : ''}`}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="h-8 w-8 rounded-vx-full border border-vx-line bg-vx-surface-2" aria-hidden="true" />
              {hasAccount && !isSubscriber && (
                <VxBadge variant="accent" className="uppercase tracking-wide">
                  Current Plan
                </VxBadge>
              )}
            </div>
            <h2 className="mb-2 text-vx-heading font-semibold text-vx-ink">Free Tier</h2>
            <p className="mb-6 text-vx-body text-vx-ink-2">Standard workspace access, pay per match.</p>
            <div className="mb-1 font-mono text-4xl font-semibold tabular-nums text-vx-ink">6%</div>
            <p className="mb-6 text-vx-label text-vx-ink-2">commission per transport (min 25€)</p>
            <ul className="mb-8 space-y-3">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-center gap-2 text-vx-body text-vx-ink-2">
                  <span className="h-4 w-4 shrink-0 rounded-vx-full border-2 border-vx-line-strong" aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <VxButton
              variant="secondary"
              size="lg"
              disabled
              title="Subscription changes are not available yet"
              className="mt-auto w-full min-h-11"
            >
              {isLoading ? 'Checking…' : hasAccount && !isSubscriber ? 'Current Plan' : 'Plan changes unavailable'}
            </VxButton>
          </VxCard>
        </div>

        {!user && !isLoading && (
          <p className="text-center text-vx-body text-vx-ink-2">
            Sign in to see which plan is active for your account.
          </p>
        )}
      </div>
    </div>
  );
}
