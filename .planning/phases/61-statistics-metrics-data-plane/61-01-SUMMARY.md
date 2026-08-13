# Plan 61-01 Summary: Backend Metrics Data Plane & Calculation Engine

Built the complete backend metrics domain under `apps/api/src/domains/metrics/` supporting database persistence, quality classification, core operational calculations, REST API endpoints, realtime event triggers, and unit testing.

## Key Changes

1. **Database Migration (`database/migrations/061_project_metrics.sql`)**:
   - Created `project_metrics` table with unique constraint on `(company_id, project_id, key, period)`.
   - Created `project_metric_snapshots` table for historical audit tracking.

2. **Domain Types & DTOs (`apps/api/src/domains/metrics/`)**:
   - Defined `ProjectMetricPublic`, `CoreOperationalMetrics`, `MetricQualityStatus`, `MetricPeriod`, `MetricSourceType`.
   - Built `SaveMetricSchema` Zod validation DTO in `dto/save-metric.dto.ts`.

3. **Metrics Repository (`metrics.repository.ts`)**:
   - Implemented `upsertMetric`, `getProjectMetrics`, `recordSnapshot`, `getMetricHistory`.
   - Created `getRunAggregates` to query run statistics from `program_runs` and `activity_events`.

4. **Metrics Calculation Engine & 4-State Classifier (`metrics.service.ts`)**:
   - Computes Core Operational Suite: Total Runs, Success Rate %, Failure Rate %, Avg Duration ms, Human Approvals, Retry Count, Delay Count.
   - Classifies quality status into 4 states: `exact`, `estimated`, `stale`, and `missing`.

5. **REST API & Realtime Integration (`metrics.controller.ts`, `metrics.routes.ts`, `projects.service.ts`)**:
   - Mounted `GET /api/v1/projects/:projectId/metrics`, `GET /api/v1/projects/:projectId/metrics/history`, `POST /api/v1/projects/:projectId/metrics/recalculate`, `POST /api/v1/projects/:projectId/metrics/reported`.
   - Integrated Socket.io `project:metrics:updated` emission and metric recalculation on program run completion/failure.

6. **Automated Unit Tests**:
   - `metrics.service.test.ts` & `metrics.routes.test.ts` verified with 100% pass rate (6/6 tests passing).

## Verification Results

```bash
node --require ts-node/register --test src/domains/metrics/metrics.service.test.ts src/domains/metrics/metrics.routes.test.ts
✔ 6 tests passing (0 failing)
```
