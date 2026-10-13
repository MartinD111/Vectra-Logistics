'use client';

import { useParams } from 'next/navigation';
import { DispatchToday } from '@/components/dispatch/DispatchToday';

export default function DashboardPage() {
  const params = useParams<{ slug: string }>();
  return <DispatchToday slug={params?.slug ?? ''} />;
}
