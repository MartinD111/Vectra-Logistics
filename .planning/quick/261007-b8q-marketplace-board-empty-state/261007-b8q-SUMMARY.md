---
id: 261007-b8q
status: complete
date: 2026-10-07
---

# Make Marketplace freight-board empty states accurate and actionable

## Result

- Replaced the generic freight-board empty message with tab-specific guidance for available loads, active bids, and completed loads.
- Filtered empty results explain the mismatch and offer a clear-filters action; an empty active-bids view can jump back to available loads.
- Shipment fetching, booking, and data behavior were not changed. No shipment or booking was created.

## Verification

- `emptyState.test.ts` — 2 passed, covering all three tabs and filtered states.
- `npm run typecheck:web` — passed for Workspaces, Marketplace, and CMR.
- Browser confirmed the true-empty available state, filtered state, filter reset, active-bids CTA, and completed empty state. Marketplace browser console had no errors or warnings.
- Restarted only the local Marketplace development container to load the mounted source.

## Files changed for this fix

- `apps/marketplace/src/app/board/page.tsx`
- `apps/marketplace/src/app/board/emptyState.ts`
- `apps/marketplace/src/app/board/emptyState.test.ts`
