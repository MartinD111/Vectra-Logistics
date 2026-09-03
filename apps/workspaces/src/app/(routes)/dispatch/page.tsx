'use client';

import React from 'react';
import { Truck } from 'lucide-react';
import { ComingSoonPlaceholder } from '@/components/common/ComingSoonPlaceholder';

export default function DispatchPage() {
  return (
    <ComingSoonPlaceholder
      title="Dispatching & Vehicle Assignment"
      description="Full fleet dispatching, dynamic load-to-vehicle allocation, and live driver assignment capabilities are currently being developed for Milestone v10.0."
      icon={Truck}
      targetMilestone="Milestone v10.0"
    />
  );
}
