import React from 'react';
import FleetOverview from '@/components/workspaces/FleetOverview';

export default async function FleetLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <div className="workspace-dashboard mx-auto w-full max-w-7xl px-4 py-6 lg:px-8">
      <FleetOverview slug={slug} />
    </div>
  );
}
