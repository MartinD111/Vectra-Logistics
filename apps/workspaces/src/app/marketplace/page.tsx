'use client';

import React from 'react';
import { BarChart3 } from 'lucide-react';
import { ComingSoonPlaceholder } from '@/components/common/ComingSoonPlaceholder';

export default function MarketplacePage() {
  return (
    <ComingSoonPlaceholder
      title="Marketplace Intelligence & LTL Matching"
      description="Freight marketplace capacity exchange, LTL matching engine, and predictive rate analytics are part of future logistics milestones."
      icon={BarChart3}
      targetMilestone="Milestone v10.0"
    />
  );
}
