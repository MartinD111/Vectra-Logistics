# Phase 81: Waterfall Tendering State Machine - Research

## 1. Database Schema (`load_tenders`)
- **Table**: `load_tenders`
- **Columns**:
  - `id` (UUID, primary key)
  - `tenant_id` (UUID, references companies)
  - `shipment_id` (UUID, references shipments)
  - `carrier_id` (UUID, references carriers)
  - `status` (TEXT: 'offered', 'accepted', 'rejected', 'expired')
  - `offered_at` (TIMESTAMPTZ)
  - `expires_at` (TIMESTAMPTZ)
  - `responded_at` (TIMESTAMPTZ, nullable)
  - `timeout_minutes` (INTEGER)
- **Migration**: `082_waterfall_tendering_state_machine.sql`
- **Atomic state transition**: `UPDATE load_tenders SET status = $1, responded_at = NOW() WHERE id = $2 AND status = 'offered'`

## 2. BullMQ Worker Pattern
- A new worker in `apps/api/src/workers/tenderingTimeout.worker.ts`.
- Payload: `{ tenderId: string, shipmentId: string }`.
- When an offer is made, a BullMQ job is enqueued with a `delay` matching the `expires_at` time (e.g., `timeout_minutes * 60 * 1000`).
- When the job executes, it checks if the tender is still `status = 'offered'`.
- If yes, it transitions it to `expired`, and triggers the next tender offer for the next ranked carrier.
- If no (already accepted/rejected), the job does nothing.

## 3. Tendering Service
- `tendering.service.ts`:
  - `offerLoad(shipmentId)`: Finds the next best carrier from `assignment_scores`, creates `load_tenders` record (`status='offered'`), enqueues the timeout job, and possibly emits a Socket.io event for the control tower (Phase 82).
  - `handleTimeout(tenderId)`: Mark as 'expired', pick the next carrier, call `offerLoad`. If no more carriers, send to manual dispatcher queue.
  - `acceptTender(tenderId)`: Update to 'accepted'.
  - `rejectTender(tenderId)`: Update to 'rejected', trigger `handleTimeout(tenderId)` immediately.

## 4. Edge Cases / Fallbacks
- Exhaustion fallback: If no more carriers to offer to, the load drops into a manual review queue.
- This fulfills D-01 (load_tenders table), D-02 (timeout configuration), D-03 (manual review queue fallback), and D-04 (DB transactions for state changes).
