'use client';

import { useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';

/** Compatibility bridge for bookmarked client records; it does not create a second CRM model. */
export default function LegacyClientRecordPage() {
  const params = useParams<{ slug: string; clientId: string }>();
  const router = useRouter();
  const search = useSearchParams();
  useEffect(() => {
    const query = search.toString();
    router.replace(`/w/${encodeURIComponent(params.slug)}/clients/${encodeURIComponent(params.clientId)}${query ? `?${query}` : ''}`);
  }, [params.clientId, params.slug, router, search]);
  return <p className="p-6 text-vx-body text-vx-ink-2">Opening client…</p>;
}
