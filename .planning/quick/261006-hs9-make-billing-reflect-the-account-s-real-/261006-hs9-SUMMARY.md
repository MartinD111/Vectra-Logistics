---
id: 261006-hs9
status: complete
date: 2026-10-06
---

# Billing reflects the account's real subscription status

Billing now reads subscription state from the authenticated account instead of presenting every visitor as an active subscriber. The page has explicit loading and signed-out states, shows Free Tier for inactive or absent subscriptions, removes the unsupported next-billing date, and keeps plan changes disabled until that capability exists.

## Verification

- `npm run test:web -- billingPage.test.ts` — 5 passed.
- `npx tsc --noEmit --incremental false -p apps/workspaces/tsconfig.json` — passed.
- Live `/billing` browser check — showed Free Tier, no renewal date, and disabled plan-change controls.
- Scoped `git diff --check` — passed. Repository-wide whitespace findings were confined to pre-existing planning research files and were not changed.

## Files

- `apps/workspaces/src/app/billing/page.tsx`
- `apps/workspaces/src/lib/billing/billingPage.test.ts`
