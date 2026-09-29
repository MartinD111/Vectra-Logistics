---
status: in-progress
date: 2026-09-06
owner: audit_logistics
---

# Restore a usable, credit-checked dispatch workflow

GSD Quick initialized with `gsd-sdk query init.quick`. Planner and executor roles are handled by this delegated workstream; the root agent coordinates shared planning state and commits.

1. Repair generic record input handling for empty optional fields and supported legacy single relations. Add an idempotent, additive migration restoring dispatch fields dropped by replacement schemas while preserving tenant custom fields and extending new-tenant schemas.
2. Reuse `invoicingService.assertCreditOk` for equipment assignment, status activation, and generic record assignments. Resolve tenant-owned related clients and shipments, including relation arrays, without adding another credit policy.
3. Implement transactional shipment attachment/detachment and stop creation/deletion/reordering. Validate collection identity and ownership before mutation. Wire the existing dispatch UI callbacks and show mutation failures.
4. Run targeted records/dispatch regression tests and TypeScript verification. Record remaining LTL, spot-price, specialized logistics and audit gaps separately; do not claim those larger products complete.

## Verification

- Block known over-limit clients before any write across status, equipment and generic mutation paths.
- Preserve atomic links and stop sequences; reject unrelated/cross-tenant records and invalid lifecycle changes.
- Existing dispatch, outbox and records tests remain meaningful and pass.
- API and Workspaces compile, or pre-existing blockers are documented precisely.

## Coordination constraints

No branch switches, commits, global STATE/ROADMAP changes, project-domain changes, or LTL solver integration in this workstream. Root records completion and performs final review.
