'use client';

import { useParams } from 'next/navigation';
import { DriverCockpit } from '@/components/driver/DriverCockpit';

export default function DriverPage() {
  const params = useParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(params?.slug) ? params.slug[0] ?? '' : params?.slug ?? '';
  return <DriverCockpit slug={slug} />;
}
