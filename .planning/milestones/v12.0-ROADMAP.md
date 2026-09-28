# Roadmap: Milestone v12.0

**4 phases** | **5 requirements mapped** | All covered ✓

| # | Phase | Goal | Requirements | Success Criteria | Status |
|---|-------|------|--------------|------------------|--------|
| 79 | Algorithmic Carrier Ranking | Rank carriers by performance via Python Engine | TENDER-02 | 2 | Completed ✓ |
| 80 | Margin Rules & Dispatch Packets | Validate margins and automate email/EDI packets | TENDER-01, DISPATCH-01 | 3 | Completed ✓ |
| 81 | Waterfall Tendering State Machine | Sequential timeouts and offers via BullMQ | TENDER-03 | 3 | Completed ✓ |
| 82 | Control Tower Dashboard | Real-time monitoring and manual intervention | MONITOR-01 | 3 | Completed ✓ |

## Phase Details

### Phase 79: Algorithmic Carrier Ranking
**Status:** Completed ✓ (2026-09-27)  
**Goal:** Implement pandas/numpy scoring models in the Matching Engine to rank carriers by historical performance.
**Requirements:** TENDER-02
**Success criteria:**
1. Engine API returns sorted carrier lists based on past acceptance and on-time stats.
2. Ranking logic includes basic mitigations against carrier starvation.

### Phase 80: Margin Rules & Dispatch Packets
**Status:** Completed ✓ (2026-09-27)  
**Goal:** Automatically validate margins on matched loads and immediately transmit packets if approved.
**Requirements:** TENDER-01, DISPATCH-01
**Success criteria:**
1. Loads with >15% margin automatically advance to "Approved" for tendering.
2. Microsoft Graph API or EDI triggers transmission of PDF Rate Con to the carrier upon match.
3. Loads below margin threshold route to a manual dispatcher review queue.

### Phase 81: Waterfall Tendering State Machine
**Status:** Completed ✓ (2026-09-27)  
**Goal:** Orchestrate sequential load offers with automated timeouts using BullMQ delayed jobs.
**Requirements:** TENDER-03
**Success criteria:**
1. Tender automatically expires if unaccepted after the configured time window.
2. Expired tender seamlessly re-routes to the next ranked carrier in the list.
3. State transitions are atomic, preventing duplicate bookings.

### Phase 82: Control Tower Dashboard
**Status:** Completed ✓ (2026-09-28)  
**Goal:** Give dispatchers a real-time funnel view of autonomous tendering operations.
**Requirements:** MONITOR-01
**Success criteria:**
1. Socket.io pushes state changes (Tendered, Accepted, Expired) to the frontend.
2. UI displays a visual funnel of the autonomous pipeline (Matched -> Offered -> Booked).
3. Dispatchers can manually intervene to override active timeouts or approve low-margin loads.
