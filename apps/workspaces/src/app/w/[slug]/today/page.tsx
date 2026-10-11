'use client';

import { useParams } from 'next/navigation';
import { RoadmapPlaceholder } from '@/components/shell/RoadmapPlaceholder';

export default function RoadmapPage() {
  const params = useParams<{ slug: string }>();
  return <RoadmapPlaceholder slug={params?.slug ?? null} variant="deliveryToday" />;
}
