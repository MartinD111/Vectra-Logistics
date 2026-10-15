'use client';

import { useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';

/** Legacy Records URLs retain workspace context and query parameters while moving to CRM. */
export default function LegacyRecordsPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const search = useSearchParams();
  useEffect(() => {
    const query = search.toString();
    router.replace(`/w/${encodeURIComponent(params.slug)}/clients${query ? `?${query}` : ''}`);
  }, [params.slug, router, search]);
  return <p className="p-6 text-vx-body text-vx-ink-2">Opening Clients…</p>;
}
