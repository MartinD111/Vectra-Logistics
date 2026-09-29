# Milestone v15.0 Requirements

## Active Requirements

### Core Tendering State Machine (CORE)
- [ ] **CORE-01**: System executes atomic offer, accept, reject, and expire state transitions for load tenders, preventing double-booking race conditions.
- [ ] **CORE-02**: System automatically transmits outbound EDI 204 Original (`00`) to the selected carrier upon entering the `offered` state.
- [ ] **CORE-03**: System processes inbound EDI 990 Rejects (`D`) and instantly cascades to the next ranked carrier, cancelling the pending timeout job.
- [ ] **CORE-04**: System automatically transmits an EDI 204 Cancellation (`01`) to a carrier if their tender times out, is force-timed-out, or is manually withdrawn.
- [ ] **CORE-05**: Dispatcher can manually force a timeout, extend a timeout (+15/30 min), or withdraw an active tender via the Control Tower UI.

### Dispatcher Ranking & Intelligence (RANK)
- [ ] **RANK-01**: Dispatcher can select a ranking profile preset (Balanced, Cost, Reliability, Speed, Custom) for a load, persisting the criteria on the load record.
- [ ] **RANK-02**: System ranks eligible carriers synchronously using the Python Matching Engine API, applying the selected ranking profile weights.
- [ ] **RANK-03**: System applies Epsilon-greedy exploration to carrier ranking to ensure new or lower-ranked carriers receive occasional evaluation volume.
- [ ] **RANK-04**: System automatically scales the Tender Response Time (TRT) timeout window dynamically based on the urgency of the scheduled pickup time (Adaptive TRT).

### Fallback & Protection (FALL)
- [ ] **FALL-01**: System auto-publishes the load to spot exchanges (Timocom/Transporeon) upon waterfall sequence exhaustion, if enabled.
- [ ] **FALL-02**: System enforces a synchronous margin semaphore gate before spot publishing, blocking the load and flagging for review if margin is unfavorable.
- [ ] **FALL-03**: System synchronously re-evaluates the client credit-risk semaphore before accepting a tender, blocking assignment if credit has deteriorated.
- [ ] **FALL-04**: System executes an automated post-exhaustion rate escalation (e.g., +5%) and re-tenders to Tier 1 carriers before proceeding to spot market fallback.
- [ ] **FALL-05**: System emits high-urgency notifications (WebSocket, audio chime, and outbox) to dispatchers for margin violations or waterfall exhaustion events.

### UI & Observability (UI)
- [ ] **UI-01**: Dispatcher can view a step-by-step visual waterfall audit timeline in the Control Tower, including carrier rank, elapsed response time, and exact EDI control numbers.
- [ ] **UI-02**: System sends an interactive Outlook email dispatch packet with cryptographically signed single-use Accept/Decline action buttons as a fallback for non-EDI carriers.

## Future Requirements
*(None explicitly deferred for this milestone)*

## Out of Scope
- **Simultaneous Broadcast to Contract Carriers**: Ruins carrier trust; broadcast is strictly reserved for the external Spot Market.
- **Unconstrained Spot Market Dumping**: Automated spot publishing without dynamic margin validation is strictly prohibited to prevent financial losses.
- **Black-Box Ranking UI**: Dispatchers must always be able to view explainable sub-score breakdowns (Cost, On-Time, Acceptance) for carrier selection.

## Traceability
- **Phase 93**: `RANK-01`, `RANK-02`, `CORE-02`
- **Phase 94**: `CORE-01`, `CORE-03`, `CORE-04`
- **Phase 95**: `RANK-03`, `RANK-04`, `FALL-03`, `FALL-04`
- **Phase 96**: `FALL-01`, `FALL-02`, `FALL-05`, `UI-02`
- **Phase 97**: `CORE-05`, `UI-01`
