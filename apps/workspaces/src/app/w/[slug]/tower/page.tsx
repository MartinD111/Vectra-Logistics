'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { ControlTowerView } from '@/components/dispatch/control-tower/ControlTowerView';

export default function TowerPage() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const loadId = searchParams.get('load');

  return (
    <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 lg:px-8">
      {loadId && (
        <p className="mb-4 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-primary-800 dark:border-primary-900 dark:bg-primary-950/30 dark:text-primary-200">
          Opened from Today for load <span className="font-semibold">{loadId}</span>. Select its tender card below for the available operational actions.
        </p>
      )}
      <ControlTowerView />
    </main>
  );
}
