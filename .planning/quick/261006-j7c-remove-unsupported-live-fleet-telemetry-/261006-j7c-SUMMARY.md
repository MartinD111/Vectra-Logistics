---
id: 261006-j7c
status: complete
completed: 2026-10-06
---

# Remove unsupported live fleet telemetry claims

Corrected the fleet telematics contract and Command Center widget. Synthetic and cache-hydrated demo snapshots now remain explicitly marked as demo even when a provider connection exists. The Fleet Health widget labels demo data clearly and hides its operational telematics KPIs; API errors and missing readings no longer become reassuring zero states, and the default safety score of 86 is gone. Critical exception status remains based on its own successful API response.

Verification passed: 16 focused API tests, 4 Fleet Health tests, API TypeScript check, Workspaces TypeScript check, scoped `git diff --check`, and live browser review confirming the demo notice and hidden telematics metrics. No vehicle or dispatch data was changed.

The dashboard route was deliberately left untouched; its generic “Live overview” and “System Online” copy is a separate audit item. No commit was made because a user-staged database migration was already present in the Git index, and it was preserved.
