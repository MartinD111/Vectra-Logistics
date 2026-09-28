# Phase 81 - Plan 01 Summary: Waterfall Tendering Database Schema & BullMQ Timeout Worker

## Completed Tasks
- **`database/migrations/082_waterfall_tendering_state_machine.sql`**:
  - Created idempotent migration establishing `load_tenders` table with `company_id`, `load_id`, `carrier_id`, `carrier_scac`, `rank_order`, `status` (`offered`, `accepted`, `rejected`, `expired`, `withdrawn`, `cancelled`), `offered_at`, `expires_at`, `responded_at`, `timeout_minutes`, and `bullmq_job_id`.
  - Added indexes on `(company_id, load_id)`, `(company_id, status)`, and `(status, expires_at) WHERE status = 'offered'`.
  - Extended `Loads` collection schema with `tender_status`, `active_tender_id`, `current_tender_rank`, and `tender_timeout_minutes`.
- **`apps/api/src/workers/tenderingTimeout.worker.ts`**:
  - Implemented BullMQ worker for `tendering-timeout` queue.
  - Implemented `scheduleTenderTimeout` for enqueuing delayed jobs based on carrier-configured timeout windows.
  - Implemented `cancelTenderTimeout` for clearing scheduled timeout jobs upon early carrier acceptance/rejection.
- **`apps/api/src/server.ts`**:
  - Wired `startTenderingTimeoutWorker()` into application bootstrap sequence.
- **Verification**:
  - `npx tsc --noEmit` on `apps/api` passed with 0 errors.
