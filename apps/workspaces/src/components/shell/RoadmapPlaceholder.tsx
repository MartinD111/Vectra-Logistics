'use client';

import Link from 'next/link';
import { VxEmptyState, useT } from '@vectra/ui';
import { buildWsHref } from '../../lib/shell/wsPath';

export type RoadmapVariant = 'tower' | 'pipeline' | 'deliveryToday';

const LINK_CLASS =
  'inline-flex items-center h-10 px-4 rounded-vx-md border border-vx-line-strong bg-vx-surface text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2';

export function RoadmapPlaceholder({ slug, variant }: { slug: string | null; variant: RoadmapVariant }) {
  const { t } = useT();
  const copy =
    variant === 'tower'
      ? { title: t('shell.roadmap.tower.title'), body: t('shell.roadmap.tower.body'), action: t('shell.roadmap.tower.action'), path: '/dashboard' }
      : variant === 'pipeline'
        ? { title: t('shell.roadmap.pipeline.title'), body: t('shell.roadmap.pipeline.body'), action: t('shell.roadmap.pipeline.action'), path: '/records' }
        : { title: t('shell.roadmap.deliveryToday.title'), body: t('shell.roadmap.deliveryToday.body'), action: t('shell.roadmap.deliveryToday.action'), path: '/fleet' };
  const href = slug ? buildWsHref(slug, copy.path) : '/';
  return (
    <div className="flex justify-center py-12">
      <VxEmptyState
        variant="roadmap"
        title={copy.title}
        body={copy.body}
        action={
          <Link href={href} className={LINK_CLASS}>
            {copy.action}
          </Link>
        }
      />
    </div>
  );
}

export default RoadmapPlaceholder;
