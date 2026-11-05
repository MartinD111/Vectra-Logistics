# Phase 104 — bounded SPOT calculator slice

Source: `.planning/PRODUCT-PRIORITIES.md` and ROADMAP Phase 104 priority override
(2026-10-19). User requested the next feasible phase on 2026-11-05. Planned via
gsd-plan-phase with the existing product priorities as the PRD express path;
implementation follows gsd-execute-phase inline. No new business-policy decisions
or agent delegation are required for this calculation-only slice.

## Locked scope

- Deliver MVP-SPOT-01 over existing SpotQuoteBlock/useSpotQuote/fleet API.
- Show costs, break-even, pricing assumptions and their provenance; a calculated
  price must not be presented as an actual market/provider offer.
- Accept actual user cost/distance/day inputs. Existing static reference inputs
  remain explicitly illustrative and unverified, with no invented update date.
- Keep existing `margin_pct` request compatibility: it is a markup on cost.
  Label it precisely and also show the resulting margin on selling price.
- Preserve authentication, current company authority and the existing credit
  enforcement path. Calculating creates no quote, booking or assignment.
- No LTL/yard/warehouse development, matching changes, new routing provider,
  external integration activation, database migration or deployment.

## Implementation discretion

Use optional typed overrides, bounded finite numeric validation, exact or unique
city matching, and one deterministic server calculation. Existing callers without
overrides continue to work. Cost components round to cents before summing so the
visible breakdown reconciles; use the displayed route distance in the calculation.
Keep optional override fields empty by default and explain that empty uses the
illustrative model. Editing inputs hides the preceding result; late responses
cannot label an edited route as calculated. Preserve input on error and retry.

## Remaining gates

97.11-09 stays awaiting actual SŽ examples/catalog/original templates/source and
operator acceptance. Phase 98 still has explicit unresolved role/bootstrap/driver
binding decisions. Neither gate is waived. This is a bounded Phase 104 slice;
INT-01..03 and the complete integration phase are not fulfilled by a cost tool.

## Canonical references

- `.planning/PRODUCT-PRIORITIES.md`, `.planning/PRODUCTION-REQUIREMENTS.md`
- `.planning/ROADMAP.md` Phase 104 priority override
- `apps/api/src/domains/fleet/spotQuote.service.ts`, `fleet.routes.ts`, `dispatcher.controller.ts`
- `apps/workspaces/src/components/projectPage/SpotQuoteBlock.tsx`
- `apps/workspaces/src/lib/api/fleet.api.ts`, `lib/hooks/useFleet.ts`
- Existing project block styles and `docs/design/redesign-2026-10/` reference
