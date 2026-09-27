# Phase 81 Verification: Waterfall Tendering State Machine

## Verification Summary
- **Phase Goal**: Orchestrate sequential load offers with automated timeouts using BullMQ delayed jobs.
- **Requirements**:
  - **TENDER-03**: System executes a time-based waterfall tendering state machine (via BullMQ) that sequentially offers loads to ranked carriers and automatically withdraws/re-routes upon timeout.
- **Status**: **PASSED (100%)**

---

## Success Criteria Verification

### Criterion 1: Tender automatically expires if unaccepted after the configured time window (TENDER-03)
- **Implementation**:
  - `database/migrations/082_waterfall_tendering_state_machine.sql` creates `load_tenders` tracking `expires_at`, `timeout_minutes`, and `bullmq_job_id`.
  - `apps/api/src/workers/tenderingTimeout.worker.ts` starts BullMQ worker on queue `tendering-timeout`, enqueuing delayed jobs via `scheduleTenderTimeout(companyId, loadId, tenderId, delayMs)`.
  - Worker executes `waterfallTenderingService.handleTimeout(tenderId, companyId, loadId)` upon expiration.
  - Carrier timeout windows are configurable via carrier profile (`tender_timeout_minutes`) with fallback to caller options or default 30 minutes (D-02).
- **Verification Evidence**:
  - `waterfall.service.test.ts` verifies:
    - Initial start reads carrier custom timeout (45 min) and schedules tender offer with correct expiration.
    - `handleTimeout` transitions offer from `offered` to `expired`.
    - BullMQ timeout cancelation is invoked when tender is accepted or rejected before expiration.

### Criterion 2: Expired tender seamlessly re-routes to the next ranked carrier in the list (TENDER-03)
- **Implementation**:
  - `apps/api/src/domains/tendering/waterfall.service.ts`:
    - Upon timeout (`handleTimeout`) or explicit carrier rejection (`rejectTender`), `startWaterfall` is immediately called to advance to the next carrier.
    - Checks past tenders for `load_id` and excludes all previously attempted carriers.
    - Obtains dynamic algorithmic rankings from `carrierRankingService.rankCarriersForLoad`.
    - Offers to the highest-ranked remaining candidate carrier.
    - If all candidate carriers are exhausted, routes load to dispatcher manual review queue (`approval_status = 'pending_review'`, `approval_reason = 'WATERFALL_EXHAUSTED'`, `tender_status = 'manual_review'`) and emits `tendering:exhausted` (D-03).
- **Verification Evidence**:
  - `waterfall.service.test.ts` verifies:
    - Timeout of Carrier 1 automatically triggers offer to Carrier 2.
    - Rejection of Carrier 1 automatically cascades to next carrier.
    - Exhaustion of all candidates transitions load to `manual_review` with reason `WATERFALL_EXHAUSTED`.

### Criterion 3: State transitions are atomic, preventing duplicate bookings (TENDER-03)
- **Implementation**:
  - `waterfall.service.ts` uses atomic SQL updates with strict status guards (D-04):
    - Acceptance: `UPDATE load_tenders SET status = 'accepted', responded_at = NOW() WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`
    - Rejection: `UPDATE load_tenders SET status = 'rejected', responded_at = NOW() WHERE id = $1 AND company_id = $2 AND status = 'offered' RETURNING *`
    - Timeout: `UPDATE load_tenders SET status = 'expired' WHERE id = $1 AND status = 'offered' RETURNING *`
  - Throws HTTP 409 Conflict if tender is no longer in `offered` state.
  - Idempotency guard on `startWaterfall`: returns active tender if one is already in `offered` status, preventing duplicate offers.
  - Automatically compiles and transmits Rate Con and BOL dispatch packet upon carrier acceptance (Phase 80 / DISPATCH-01 integration).
- **Verification Evidence**:
  - `waterfall.service.test.ts` verifies:
    - Concurrent or late acceptance attempts on expired tenders throw HTTP 409 conflict.
    - Active offer check prevents duplicate offers.
    - Acceptance triggers dispatch packet compilation and updates load status to `accepted`.

---

## Automated Test Execution Summary
- `src/domains/tendering/waterfall.service.test.ts`: 9/9 passed.
- `src/domains/tendering/margin.service.test.ts`: 8/8 passed.
- `src/domains/tendering/dispatch-packet.service.test.ts`: 7/7 passed.
- `src/domains/tendering/carrier-ranking.service.test.ts`: 4/4 passed.
- Total domain tests: **28 passed, 0 failed**.
- `npx tsc --noEmit`: Clean compilation, 0 errors.
