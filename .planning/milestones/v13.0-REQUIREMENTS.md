# Milestone v13.0 Requirements

## Spot Market Integration (SPOT)
- [x] **SPOT-01 (Tenant Config)**: Workspaces can securely configure and store their own API credentials for external freight exchanges (Timocom, Transporeon).
- [ ] **SPOT-02 (Rate Intelligence)**: System fetches live spot market rates for active load routes and calculates margin deltas against internal carrier rates.
- [ ] **SPOT-03 (Auto-Publish)**: When the internal waterfall tendering cascade exhausts, the system automatically publishes the unmatched load to the configured spot market exchange.
- [ ] **SPOT-04 (Control Tower UI)**: The Control Tower dashboard displays live spot rates on load cards and includes a new "Spot Market" Kanban lane for published loads.

## Future Requirements
- **SPOT-05**: Two-way bid acceptance (automatically routing external carrier bids back into Vectra for 1-click booking). (Deferred to v14.0 or later).

## Traceability
- SPOT-01 -> Phase 83
- SPOT-02 -> Phase 84
- SPOT-03 -> Phase 85
- SPOT-04 -> Phase 86
