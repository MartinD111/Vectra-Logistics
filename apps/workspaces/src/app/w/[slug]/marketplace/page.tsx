'use client';

import React from 'react';
import { BarChart3 } from 'lucide-react';
import { ComingSoonPlaceholder } from '@/components/common/ComingSoonPlaceholder';

export default function MarketplacePage() {
  return (
    <ComingSoonPlaceholder
      title="Warehouse Marketplace & LTL Matching"
      description="Warehouse marketplace, LTL matching and shipment consolidation are planned for a later release."
      icon={BarChart3}
      targetMilestone="Later release"
    />
  );
}
