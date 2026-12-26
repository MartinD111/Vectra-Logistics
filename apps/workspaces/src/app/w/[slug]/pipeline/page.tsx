'use client';

import dynamic from 'next/dynamic';
import { useT } from '@vectra/ui';

function ProcessWorkspaceLoading() {
  const { t } = useT();
  return <p role="status" className="p-6">{t('common.loading.label')}</p>;
}

const ProcessWorkspace = dynamic(() => import('@/components/processes/ProcessWorkspace'), {
  loading: () => <ProcessWorkspaceLoading />,
});

export default function PipelinePage() {
  return <ProcessWorkspace />;
}
