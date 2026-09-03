---
wave: 2
depends_on:
  - 01-PLAN.md
autonomous: true
requirements:
  - PILOT-01
files_modified:
  - apps/api/src/domains/dashboard/pilot-flow.test.ts
must_haves:
  - Automated test verifying end-to-end pilot pipeline from project to dashboard summary.
  - Zero mock bypasses: authentic metric classification and blockage detection.
  - Validates full success flow and roadblock detection for awaiting_approval/failed states.
---

# Phase 63: Coming Soon Surface & Market Pilot - Wave 2 Automated Pilot Verification

<task>
  <read_first>
    - apps/api/src/domains/dashboard/dashboard.service.ts
    - apps/api/src/domains/metrics/metrics.service.ts
    - apps/api/src/domains/metrics/metrics.service.test.ts
  </read_first>
  <action>
    Create `apps/api/src/domains/dashboard/pilot-flow.test.ts`.
    Implement automated tests using `node:test` and `node:assert/strict`:
    1. **Pilot Success Flow Test:**
       - Mock database / repository calls to simulate an active pilot project with 1 program run (`status = 'success'`).
       - Compute operational metrics with `MetricsService` and verify that quality status is classified as `'exact'`.
       - Query `dashboardService.getDashboardSummary(companyId, {})`.
       - Assert that:
         - The pilot project is returned in the summary.
         - `runStats.total === 1` and `runStats.success === 1`.
         - `blockages` array is empty (`length === 0`).
         - `latestMetrics` contains exact-quality metrics.
    2. **Roadblock & Anomaly Detection Test:**
       - Simulate a run with `status = 'awaiting_approval'` or `status = 'failed'`, and a metric with `quality_status = 'missing'`.
       - Query `dashboardService.getDashboardSummary(companyId, {})`.
       - Assert that:
         - `blockages` array contains entries for the run and the missing metric.
         - Filtering by `qualityStatus = 'missing'` returns the project.
    3. Verify execution with `npx tsx --test apps/api/src/domains/dashboard/pilot-flow.test.ts`.
  </action>
  <acceptance_criteria>
    - `apps/api/src/domains/dashboard/pilot-flow.test.ts` contains `describe('Pilot Market Flow Verification'`
    - `apps/api/src/domains/dashboard/pilot-flow.test.ts` imports `dashboardService`
    - `apps/api/src/domains/dashboard/pilot-flow.test.ts` verifies `runStats.success`
    - `apps/api/src/domains/dashboard/pilot-flow.test.ts` verifies `blockages`
  </acceptance_criteria>
</task>
