'use client';

import dynamic from 'next/dynamic';

const ProcessWorkspace = dynamic(() => import('@/components/processes/ProcessWorkspace'), {
  loading: () => <p role="status" className="p-6">Nalagam AI graditelja procesov …</p>,
});

export default function RoadmapPage() {
  return <ProcessWorkspace />;
}
