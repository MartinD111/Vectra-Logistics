---
id: 261006-k2a
status: complete
completed: 2026-10-06
---

# Remove fabricated Fleet AI analytics

The Command Center Fleet AI card no longer analyzes generated telemetry. It uses the shared telematics query, visibly identifies demo readings, and suppresses analysis when readings are demo, unavailable, or empty. It no longer fetches synthetic fuel/safety/DTC history or falls back to fabricated sample charts and operational claims. When live readings and configured AI are available, it analyzes only the current snapshot; invalid responses and AI errors are shown with retry.

Verification passed: 6 focused tests, Workspaces TypeScript check, scoped `git diff --check`, and read-only browser review of `/dashboard`. The browser showed “Demo data” and explicitly stated that generated readings are not sent to AI; query controls and results were absent. No operational data was changed or staged.
