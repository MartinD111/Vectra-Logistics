---
status: testing
phase: 94-closed-loop-edi-cascade-atomic-transitions
source: 94-01-SUMMARY.md, 94-02-SUMMARY.md, 94-03-SUMMARY.md
started: 2026-10-03T08:25:00Z
updated: 2026-10-03T08:25:00Z
---

## Current Test

number: 1
name: Cold Start Smoke Test
expected: |
  Kill any running server/service. Clear ephemeral state (temp DBs, caches, lock files). Start the application from scratch. Server boots without errors, any seed/migration completes, and a primary query (health check, homepage load, or basic API call) returns live data.
awaiting: user response

## Tests

### 1. Cold Start Smoke Test
expected: Kill any running server/service. Clear ephemeral state (temp DBs, caches, lock files). Start the application from scratch. Server boots without errors, any seed/migration completes, and a primary query (health check, homepage load, or basic API call) returns live data.
result: [pending]

### 2. Atomic Row Locking on Concurrent Accept vs Timeout
expected: When an acceptance and a timeout/withdrawal race concurrently on the same tender, transactional row locking (SELECT ... FOR UPDATE via withTransaction) ensures exactly one operation succeeds, and the other is cleanly rejected with a 409 Conflict without double-awarding the load.
result: [pending]

### 3. Outbound EDI 204 Cancellation Automation
expected: When an active EDI load tender expires, is force-timed out, or is manually withdrawn, an outbound EDI 204 with Purpose Code '01' (Cancellation) is automatically generated for the carrier, while errors are absorbed without stalling the cascade progression.
result: [pending]

### 4. Inbound EDI 990 Decline Triggers Immediate Waterfall Cascade
expected: When an inbound EDI 990 with Decline action code ('D') is received, the pending BullMQ timeout timer is immediately cancelled, the active tender status is marked 'declined', and the waterfall automatically and synchronously tenders to the next ranked carrier.
result: [pending]

### 5. Inbound EDI 990 Acceptance and Late Accept Rejection
expected: When an inbound EDI 990 with Accept action code ('A') is received for an active tender, the tender is accepted, load is awarded, and timer is cancelled. If received after the tender has already expired or been awarded to another carrier, it is rejected with a 409 Conflict without unseating the current carrier.
result: [pending]

### 6. Inbound EDI 990 Counter-Offer Routing
expected: When an inbound EDI 990 with Counter-Offer code ('C') is received, the tender is flagged for manual review with the counter-offer terms, and the waterfall cascade does not automatically re-tender.
result: [pending]

## Summary

total: 6
passed: 0
issues: 0
pending: 6
skipped: 0

## Gaps

[none yet]
