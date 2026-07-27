'use client';

// Reviewer-only marketplace review queue route (MKT-02/MKT-04). Reached by
// direct link only — no sidebar nav entry, per D-02: reviewer eligibility
// is a backend-only allow-list check with no client-derivable role, so a
// nav item would need to render for every user and 403 for most.

import MarketplaceReviewQueue from '@/components/settings/MarketplaceReviewQueue';

export default function PluginsReviewPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <h1 className="text-2xl font-bold dark:text-white">Marketplace Review Queue</h1>
      <MarketplaceReviewQueue />
    </div>
  );
}
