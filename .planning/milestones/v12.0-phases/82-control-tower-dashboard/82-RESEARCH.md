# Phase 82 Research: Control Tower Dashboard

## Context & Objectives
Phase 82 delivers the central operational monitoring and manual intervention surface for Milestone v12.0 (Autonomous Dispatch & Load Tendering), fulfilling requirement **MONITOR-01**:
> Dispatchers can view a real-time (Socket.io) control tower dashboard showing the funnel of active autonomous tenders, with plain-language audit logs and manual override controls.

The autonomous tendering engine developed in Phases 79-81 (carrier ranking, margin gates, dispatch packets, and BullMQ waterfall state machine) executes autonomously in the background. Without an operational control tower, dispatchers have no visual visibility into live timeouts, carrier cascades, margin review bottlenecks, or carrier declines.

Phase 82 bridges backend autonomy with human-in-the-loop oversight through:
1. **Unified Navigation**: First-class "Control Tower" tab in the existing `/dispatch` page alongside Loads, Shipments, and Fleet Map (D-01).
2. **Visual Kanban Funnel**: Five operational pipeline columns (`Pending Margin Review` -> `Waterfall Queued` -> `Active Offer` -> `Booked` -> `Exhausted / Manual`) with live countdown timers and top KPI metric cards (D-02).
3. **Full Operational Intervention Suite**: Direct controls for "Force Timeout / Advance to Next Carrier", "Withdraw/Cancel Tender", "Extend Timeout (+15m/+30m)", and "Inline Margin Approve & Start Waterfall" (D-03).
4. **Plain-Language Audit Trail**: Slide-over Tender Detail Drawer with chronological plain-language event explanations, carrier rank scores, and EDI/email dispatch packet transmission status (D-04).
5. **Real-time Socket.io Synchronization**: Instant UI updates across all dispatcher clients on tender offers, expirations, acceptances, rejections, and manual overrides.

---

## Technical Architecture & Component Breakdown

```
┌────────────────────────────────────────────────────────────────────────┐
│                        apps/workspaces/                                │
│       /dispatch (activeTab: 'control-tower')                           │
├────────────────────────────────────────────────────────────────────────┤
│  Top Metrics: Active Tenders | Win Rate | Avg Acceptance | Margin Queue│
│                                                                        │
│  Kanban Funnel:                                                        │
│  ┌──────────────┬──────────────┬──────────────┬──────────────┬────────┐│
│  │Pending Review│Queued Tenders│ Active Offer │ Booked Loads │Exhausted││
│  │ (Low Margin) │ (Eligible)   │(Live Timer ⏱)│(Packet Sent) │(Manual)││
│  │              │              │              │              │        ││
│  │ [Load Card]  │ [Load Card]  │ [Load Card]  │ [Load Card]  │[Card]  ││
│  └──────────────┴──────────────┴──────────────┴──────────────┴────────┘│
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Socket.io (company:ID room)
                                    │ REST API (/api/v1/tendering/...)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                             apps/api/                                  │
│                 src/domains/tendering/                                 │
├────────────────────────────────────────────────────────────────────────┤
│  - WaterfallTenderingService (forceTimeout, withdraw, extendTimeout)   │
│  - MarginService (approveMargin, reviewQueue)                          │
│  - TenderingController & Routes                                        │
│    - GET  /api/v1/tendering/control-tower/funnel                       │
│    - POST /api/v1/tendering/tenders/:tenderId/force-timeout            │
│    - POST /api/v1/tendering/loads/:loadId/withdraw                     │
│    - POST /api/v1/tendering/tenders/:tenderId/extend-timeout           │
│  - Realtime Bus: emitToRoom('company:ID', 'tendering:*')               │
│  - BullMQ Delayed Worker: tenderingTimeout.worker                      │
└────────────────────────────────────────────────────────────────────────┘
```

---

## Backend Endpoints & Service Extensions

### 1. Control Tower Funnel Aggregator (`GET /api/v1/tendering/control-tower/funnel`)
Returns pre-grouped load stages and summary metrics in a single performant query:
- **Pending Review**: Loads where `props.approval_status = 'pending_review'`.
- **Queued Tenders**: Loads where `props.approval_status = 'approved'` and `props.tender_status = 'queued'` (or ready to start waterfall).
- **Active Offer**: Loads currently in `props.tender_status = 'tendered'` with their latest active tender from `load_tenders` (`status = 'offered'`), carrier details, and calculated `remaining_seconds = MAX(0, expires_at - NOW())`.
- **Booked Loads**: Loads where `props.tender_status = 'accepted'` (completed within the last 24h or current active dispatch cycle).
- **Exhausted / Manual**: Loads where `props.tender_status = 'manual_review'` or `props.approval_reason = 'WATERFALL_EXHAUSTED'`.
- **Metrics Summary**:
  - `active_tenders_count`: total loads currently in active offer
  - `auto_tender_win_rate`: percentage of tendered loads accepted
  - `avg_acceptance_minutes`: mean duration from `offered_at` to `responded_at` for accepted tenders
  - `pending_margin_review_count`: total loads needing margin sign-off

### 2. Manual Override Endpoints

#### a. Force Timeout & Advance to Next Carrier (`POST /api/v1/tendering/tenders/:tenderId/force-timeout`)
- Calls `waterfallService.forceTimeout(companyId, tenderId)`:
  - Validates tender is in `offered` status.
  - Updates `load_tenders` set `status = 'expired'`, `responded_at = NOW()`.
  - Cancels scheduled BullMQ delayed timeout job for this tender.
  - Emits `tendering:expired` with `{ load_id, tender_id, forced: true }`.
  - Automatically triggers `startWaterfall(companyId, loadId)` to offer to the next ranked carrier.
  - Returns `{ success: true, next_tender: ... }`.

#### b. Withdraw / Cancel Tender (`POST /api/v1/tendering/loads/:loadId/withdraw`)
- Calls `waterfallService.withdrawTender(companyId, loadId, { reason })`:
  - Locates active tender if any, marks `status = 'cancelled'`.
  - Cancels scheduled BullMQ job.
  - Updates load record: `props.tender_status = 'withdrawn'`, `props.approval_status = 'manual_review'`.
  - Emits `tendering:withdrawn`.
  - Returns updated load record.

#### c. Extend Timeout (`POST /api/v1/tendering/tenders/:tenderId/extend-timeout`)
- Calls `waterfallService.extendTimeout(companyId, tenderId, { extensionMinutes: 15 | 30 })`:
  - Validates tender is active.
  - Recalculates `expires_at = current_expires_at + (extensionMinutes * 60 * 1000)`.
  - Reschedules BullMQ delayed job.
  - Emits `tendering:extended` with `{ load_id, tender_id, new_expires_at }`.
  - Returns updated tender.

---

## Frontend Architecture & Component Specifications

### 1. File Structure
- `apps/workspaces/src/lib/api/tendering.api.ts`: API client functions for all tendering, funnel, and override routes.
- `apps/workspaces/src/lib/hooks/useControlTower.ts`: React Query hooks (`useControlTowerFunnel`, `useForceTimeout`, `useWithdrawTender`, `useExtendTimeout`, `useApproveMargin`) + Socket.io listener updating local query cache.
- `apps/workspaces/src/components/dispatch/control-tower/`:
  - `ControlTowerView.tsx`: Main container mounting metrics, search/filter controls, and the funnel board.
  - `ControlTowerMetrics.tsx`: KPI cards (Active Tenders, Auto-Tender Win Rate, Avg Acceptance Time, Margin Flagged).
  - `ControlTowerFunnel.tsx`: 5-column horizontal Kanban board with responsive drag-free lane columns.
  - `TenderCard.tsx`: Individual load card rendering origin/destination, cargo weight, target rate, carrier rank badge, animated live countdown timer, and quick action buttons.
  - `TenderDetailDrawer.tsx`: Slide-over inspection drawer with chronological plain-language event timeline, carrier score metrics, dispatch packet status, and full manual override actions.
- `apps/workspaces/src/app/(routes)/dispatch/page.tsx`: Updated tab navigation with new `'control-tower'` tab option and view rendering.

### 2. Live Countdown Timer Mechanism
- Each `TenderCard` with an active offer calculates:
  `remainingMs = Math.max(0, new Date(expiresAt).getTime() - Date.now())`
- A client-side `useEffect` interval (1-second tick) decrements the counter locally without issuing HTTP requests.
- Visual state:
  - `> 10 min`: Emerald green progress bar
  - `5 - 10 min`: Amber warning progress bar
  - `< 5 min`: Crimson red pulsating progress bar
  - `<= 0 s`: Displays "Expiring..." while waiting for server event cascade.

### 3. Plain-Language Audit Trail Synthesis
In `TenderDetailDrawer.tsx`, historical events from `LoadTender[]`, load creation, and dispatch packets are converted into intuitive human-readable statements:
- `"Offer #1 dispatched to Schnell Logistics (Rank 1, Score 88.5). 30-minute response window started."`
- `"Timeout expired with no carrier response after 30 minutes. Cascaded to Rank 2."`
- `"Offer #2 declined by BlueLogistics ('No Equipment Available'). Immediate cascade triggered."`
- `"Offer #3 accepted by ExpressTrans at 15:22. Rate Con PDF generated & EDI 204 transmitted."`
- `"Dispatcher manually extended timeout by +15 minutes (new deadline 15:45)."`
- `"Dispatcher manually forced timeout override. Waterfall advanced to next carrier."`

---

## Verification & Testing Strategy

1. **Backend Unit & Integration Tests (`apps/api/src/domains/tendering/waterfall.service.test.ts` & `control-tower.test.ts`)**:
   - Verify `forceTimeout` atomically expires active offer and triggers waterfall cascade.
   - Verify `withdrawTender` cancels timeout job and sets status to manual review.
   - Verify `extendTimeout` updates expiration timestamp and reschedules queue job.
   - Verify `getFunnelData` correctly partitions loads into 5 stages and calculates metrics.

2. **Frontend Component Tests (`apps/workspaces/src/components/dispatch/control-tower/ControlTower.test.tsx`)**:
   - Verify Kanban columns render appropriate load cards.
   - Verify live countdown timer ticks down and formats minutes/seconds correctly.
   - Verify manual override buttons trigger mutations.
   - Verify slide-over detail drawer renders plain-language events.

3. **Type-checking & Lint**:
   - Backend: `npm --prefix apps/api run build` / `npx tsc --noEmit`
   - Frontend: `npm --prefix apps/workspaces run type-check` or `npx tsc --noEmit`

---

## RESEARCH COMPLETE
