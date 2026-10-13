---
id: 261006-igx
status: complete
date: 2026-10-06
---

# Workspaces dashboard now uses real navigation and fleet data

Replaced hard-coded pinned/recent tools, made-up recency, fake template suggestions, and invented fleet KPIs with working shortcuts to existing workspace tabs, an Automations link, an explicit recent-activity-not-tracked message, and a fleet summary derived from saved vehicle records.

## Verification

- Dashboard fleet-summary tests — 2 passed.
- Fleet API tests — 4 passed.
- Workspaces TypeScript check — passed.
- Live browser check — real empty fleet shown; all shortcuts reached existing destinations; Automations opened `/automations`.
- Scoped `git diff --check` — passed; no data writes performed.

## Files

- `apps/workspaces/src/components/workspaces/DashboardTab.tsx`
- `apps/workspaces/src/app/workspaces/page.tsx`
- `apps/workspaces/src/lib/workspaces/dashboardSummary.ts`
- `apps/workspaces/src/lib/workspaces/dashboardSummary.test.ts`
