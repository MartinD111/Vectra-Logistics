'use client';

import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const SUBSCRIBER_FEATURES = [
  'No advertisements',
  'Full CRM Helper features',
  'Priority algorithm matching',
];

const FREE_FEATURES = [
  'Ad-supported platform',
  'Basic Marketplace access',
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
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <header className="flex items-center gap-3 border-b pb-4 dark:border-dark-border">
        <CreditCard size={28} className="text-primary-500" aria-hidden="true" />
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Billing &amp; Subscription</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Your plan status and available plan details.</p>
        </div>
      </header>

      <section
        aria-live="polite"
        className="saas-card bg-gradient-to-r from-primary-50/50 to-transparent dark:from-primary-900/10"
      >
        <h2 className="mb-2 text-lg font-bold text-gray-800 dark:text-gray-100">Current Plan</h2>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-primary-200 bg-primary-100 px-3 py-1 text-sm font-bold text-primary-800 dark:border-primary-800 dark:bg-primary-900 dark:text-primary-300">
            {currentPlan}
          </span>
          {hasAccount && (
            <span className="text-sm text-gray-500 dark:text-gray-400">
              Plan changes are not available here yet.
            </span>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section
          aria-label="Subscriber plan"
          className={`saas-card relative ${isSubscriber ? 'ring-2 ring-primary-500' : ''}`}
        >
          {isSubscriber && (
            <span className="absolute right-0 top-0 rounded-bl-lg rounded-tr-xl bg-primary-500 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
              Current Plan
            </span>
          )}
          <ShieldCheck size={32} className="mb-4 text-primary-500" aria-hidden="true" />
          <h2 className="mb-2 text-2xl font-bold text-gray-900 dark:text-white">Subscriber</h2>
          <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">Professional fleet optimization.</p>
          <div className="mb-1 text-5xl font-extrabold text-gray-900 dark:text-white">3%</div>
          <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">commission per transport (min 15€)</p>
          <ul className="mb-8 space-y-3">
            {SUBSCRIBER_FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <CheckCircle2 size={16} className="text-primary-500" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled
            title="Subscription changes are not available yet"
            className="saas-button cursor-not-allowed bg-slate-200 text-slate-700 opacity-70 dark:bg-slate-700 dark:text-white"
          >
            {isLoading ? 'Checking…' : isSubscriber ? 'Current Plan' : 'Plan changes unavailable'}
          </button>
        </section>

        <section
          aria-label="Free tier plan"
          className={`saas-card ${hasAccount && !isSubscriber ? 'ring-2 ring-primary-500' : ''}`}
        >
          {hasAccount && !isSubscriber && (
            <span className="inline-flex rounded-full bg-primary-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-primary-800 dark:bg-primary-900 dark:text-primary-300">
              Current Plan
            </span>
          )}
          <div className="mb-4 h-8 w-8 rounded-full bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
          <h2 className="mb-2 text-2xl font-bold text-gray-900 dark:text-white">Free Tier</h2>
          <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">Free to join, pay per match.</p>
          <div className="mb-1 text-5xl font-extrabold text-gray-900 dark:text-white">6%</div>
          <p className="mb-6 text-sm text-gray-500 dark:text-gray-400">commission per transport (min 25€)</p>
          <ul className="mb-8 space-y-3">
            {FREE_FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <span className="h-4 w-4 rounded-full border-2 border-gray-300 dark:border-gray-600" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled
            title="Subscription changes are not available yet"
            className="saas-button cursor-not-allowed border-2 border-primary-600 bg-transparent text-primary-600 opacity-70 dark:border-primary-500 dark:text-primary-400"
          >
            {isLoading ? 'Checking…' : hasAccount && !isSubscriber ? 'Current Plan' : 'Plan changes unavailable'}
          </button>
        </section>
      </div>

      {!user && !isLoading && (
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          Sign in to see which plan is active for your account.
        </p>
      )}
    </main>
  );
}
