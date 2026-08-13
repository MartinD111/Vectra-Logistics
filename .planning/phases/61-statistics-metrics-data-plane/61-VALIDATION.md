# Phase 61: Statistics & Metrics Data Plane - Validation Strategy

**Phase:** 61-statistics-metrics-data-plane  
**Date:** 2026-08-13  
**Status:** Active  

---

## 1. Validation Architecture & Checkpoints

Phase 61 validation ensures that statistics and metrics are computed correctly, categorized by quality status, stored durably, and broadcast in real time without regressions.

### Automated Testing Suite

1. **Unit Verification (`metrics.service.test.ts` & `metrics.quality.test.ts`):**
   - Verify calculation of `total_runs`, `success_rate_pct`, `failure_rate_pct`, `avg_duration_ms`, `human_approvals_count`, `retry_count`, and `delay_count`.
   - Verify quality status classification logic (`exact`, `estimated`, `stale`, `missing`).
   - Verify handling of empty/zero run states with explicit missing remediation hints.

2. **API & Route Verification (`metrics.routes.test.ts`):**
   - `GET /api/v1/projects/:projectId/metrics` — returns 200 with structured `ProjectMetric` list.
   - `GET /api/v1/projects/:projectId/metrics/history` — returns 200 with historical snapshots.
   - `POST /api/v1/projects/:projectId/metrics/recalculate` — triggers dual-mode recalculation.
   - `POST /api/v1/projects/:projectId/metrics/reported` — records manual metric values.

3. **Event & Real-time Integration (`metrics.events.test.ts`):**
   - Verify outbox event handler reacts to `program:run:completed` and updates metrics.
   - Verify Socket.io event `project:metrics:updated` is broadcasted to the project room.

4. **Frontend API & Component Integration (`apps/workspaces/src/lib/api/metrics.api.ts` & `useMetrics.ts`):**
   - Verify type safety of frontend API client and React Query hooks.

---

## 2. Verification Checklist

- [ ] Database Migration / SQL file `061_project_metrics.sql` executes idempotently.
- [ ] Backend domain `apps/api/src/domains/metrics/` implemented with controller, service, repository, routes, and DTOs.
- [ ] Outbox listener hooks into `program:run:completed` and `program:run:failed` events.
- [ ] WebSockets event `project:metrics:updated` emitted on recalculation.
- [ ] All unit and integration test suites pass clean.
