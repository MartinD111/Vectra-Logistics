# Plan 93-01: Schema & Constants - Summary

**Executed:** 2026-09-30
**Status:** Completed
**Wave:** 1

## Tasks Completed

1. **Task 1: Migration `021_tendering_edi_correlation.sql`**
   - Verified migration file adding correlation columns (`edi_204_transaction_id`, `edi_990_transaction_id`, `dispatch_channel`, `ranking_score`, `ranking_sub_scores`, `ranking_preset`).
   - Indexes on `idx_load_tenders_edi_204` and `idx_load_tenders_edi_990`.

2. **Task 2: Constants & Normalization `tendering.constants.ts`**
   - Configured `RANKING_PRESETS` for Balanced, Cost, Reliability, and Speed.
   - Implemented `resolveAndNormalizeWeights` ensuring custom and preset weights normalize to sum = 1.0 (100%).

3. **Task 3: Domain Types `LoadTender` extensions in `tendering.types.ts`**
   - Added `edi_204_transaction_id`, `edi_990_transaction_id`, `dispatch_channel`, `ranking_score`, `ranking_sub_scores`, `ranking_preset`.

4. **Task 4: Carrier Props in `tendering.types.ts`**
   - Added `CarrierProps` interface with `preferred_channel?: 'edi' | 'email'` and `edi_enabled?: boolean`.
   - Extended `CandidateCarrierQuote` with `props?: CarrierProps`, `preferred_channel`, and `edi_enabled`.

## Key Files Created/Modified
- `database/migrations/021_tendering_edi_correlation.sql`
- `apps/api/src/domains/tendering/tendering.constants.ts`
- `apps/api/src/domains/tendering/tendering.types.ts`

## Self-Check: PASSED
- `database/migrations/021_tendering_edi_correlation.sql` contains required ALTER TABLE statements and indexes.
- `apps/api/src/domains/tendering/tendering.constants.ts` contains `RANKING_PRESETS` and `resolveAndNormalizeWeights`.
- `apps/api/src/domains/tendering/tendering.types.ts` contains all required schema and carrier prop types.
