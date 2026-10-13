---
id: 261006-i6t
status: complete
date: 2026-10-06
---

# Profile Subscription controls

Profile now maps only the authenticated account's subscription value to its current plan, prompts signed-out users to sign in, and disables both plan-change controls with a clear explanation. The action labels and current-plan selection are driven by a small tested helper, keeping the Profile view aligned with Billing.

## Verification

- `npm run test:web -- profileSubscription.test.ts` — 4 passed.
- Workspaces TypeScript check — passed.
- Live read-only Profile → Subscription check — Free Tier correctly shown as current and both plan-change controls visibly disabled.
- Scoped `git diff --check` — passed.
- No plan-change action or account mutation was attempted.

## Files

- `apps/workspaces/src/app/profile/page.tsx`
- `apps/workspaces/src/lib/billing/profileSubscription.ts`
- `apps/workspaces/src/lib/billing/profileSubscription.test.ts`
