'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { VxCard, VxEmptyState } from '@vectra/ui';

export default function SettlementsRoadmapPage() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] ?? '' : params?.slug ?? '';
  const billingHref = rawSlug ? `/w/${encodeURIComponent(rawSlug)}/billing` : '/';

  return (
    <div className="min-h-[calc(100vh-80px)] bg-vx-canvas px-4 py-12 text-vx-ink sm:px-6 lg:px-8">
      <VxCard padding="lg" className="mx-auto max-w-2xl">
        <VxEmptyState
          variant="roadmap"
          headingAs="h2"
          title="Driver Settlements are on the roadmap"
          body="Automated driver payroll, fuel reconciliation, and settlement reporting are planned for a later release."
          action={
            <Link
              href={billingHref}
              className="mt-2 inline-flex min-h-11 items-center justify-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition"
            >
              Back to Billing
            </Link>
          }
        />
      </VxCard>
    </div>
  );
}
