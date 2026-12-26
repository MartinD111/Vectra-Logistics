'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { VxCard, VxEmptyState } from '@vectra/ui';

export default function RateParserRoadmapPage() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] ?? '' : params?.slug ?? '';
  const encodedSlug = rawSlug ? encodeURIComponent(rawSlug) : '';
  const automationsHref = encodedSlug ? `/w/${encodedSlug}/automations` : '/';
  const pipelineHref = encodedSlug ? `/w/${encodedSlug}/pipeline` : '/';

  return (
    <div className="min-h-[calc(100vh-80px)] bg-vx-canvas px-4 py-12 text-vx-ink sm:px-6 lg:px-8">
      <VxCard padding="lg" className="mx-auto max-w-2xl">
        <VxEmptyState
          variant="roadmap"
          headingAs="h2"
          title="Automated PDF rate parsing is on the roadmap"
          body="Direct PDF rate-confirmation extraction is planned for a later release. Use Workflow Automations or the AI Process Builder to structure document and spreadsheet workflows today."
          action={
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={automationsHref}
                className="inline-flex min-h-11 items-center justify-center rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition"
              >
                Open Automations
              </Link>
              <Link
                href={pipelineHref}
                className="inline-flex min-h-11 items-center justify-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vx-accent transition"
              >
                Open AI Process Builder
              </Link>
            </div>
          }
        />
      </VxCard>
    </div>
  );
}
