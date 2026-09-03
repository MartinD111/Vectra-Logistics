'use client';

import React from 'react';
import { Truck } from 'lucide-react';
import { ComingSoonPlaceholder } from '@/components/common/ComingSoonPlaceholder';

export default function FleetManagementPage() {
  return (
    <ComingSoonPlaceholder
      title="Fleet Management & Telematics"
      description="Direct vehicle telematics, tachograph monitoring, driver compliance management, and maintenance logs are scheduled for upcoming fleet milestones."
      icon={Truck}
      targetMilestone="Milestone v10.0"
    />
  );
}
