'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { DispatchToday } from '@/components/dispatch/DispatchToday';

export default function DashboardPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const slug = params?.slug ?? '';
  const isDriver = user?.role === 'driver';

  useEffect(() => {
    if (isDriver && slug) {
      router.replace(`/w/${encodeURIComponent(slug)}/driver`);
    }
  }, [isDriver, router, slug]);

  if (isDriver) return null;
  return <DispatchToday slug={slug} />;
}
