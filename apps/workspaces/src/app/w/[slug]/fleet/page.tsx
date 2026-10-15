import React from 'react';
import FleetOverview from '@/components/workspaces/FleetOverview';

export default function FleetLandingPage({ params }: { params: { slug: string } }) {
  return (
    <main className="workspace-dashboard mx-auto w-full max-w-7xl px-4 py-6 lg:px-8">
      <FleetOverview slug={params.slug} />
    </main>
  );
}
