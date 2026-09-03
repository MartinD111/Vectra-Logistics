'use client';

import React from 'react';
import { Navigation } from 'lucide-react';
import { ComingSoonPlaceholder } from '@/components/common/ComingSoonPlaceholder';

export default function RoutesPage() {
  return (
    <ComingSoonPlaceholder
      title="Dynamic Routes & Multi-Stop Optimization"
      description="Multi-stop route planning, turn-by-turn navigation integrations, and toll cost optimization will be introduced in upcoming logistics milestone releases."
      icon={Navigation}
      targetMilestone="Milestone v10.0"
    />
  );
}
