# Phase 61: Statistics & Metrics Data Plane - Technical Research

**Phase:** 61-statistics-metrics-data-plane  
**Date:** 2026-08-13  
**Status:** Completed  
**Requirements Addressed:** STAT-01, STAT-02, STAT-03  

---

## 1. Executive Summary

Phase 61 builds the underlying **Statistics & Metrics Data Plane** for the Vectra platform. It guarantees that project dashboards, program run analytics, and operational metrics are derived exclusively from verifiable domain events (`Project`, `Program`, `ProgramRun`, `ProgramResult`, `Metric`) rather than static or hardcoded values.

### Core Architecture Highlights
1. **Unified Schema & Identifiers (STAT-01):** Standardized TypeScript contracts for `ProjectMetric`, `MetricSnapshot`, and entity relationships (`companyId`, `projectId`, `programId`, `runId`, `resultId`, `metricId`).
2. **Quality Semaphore Classifier (STAT-02):** Explicit 4-state data quality classification (`exact` | `estimated` | `stale` | `missing`) and source provenance (`calculated` | `reported` | `estimated` | `missing`).
3. **Dual-Mode Aggregation Pipeline (STAT-02, STAT-03):** Event-driven recalculation triggered via the Event Outbox / Socket.io bus on `program:run:completed` and `program:run:failed` + manual recalculation endpoint (`POST /api/v1/projects/:id/metrics/recalculate`).
4. **Core Operational Metrics Suite (STAT-03):** Automated computation of Total Runs, Success Rate %, Failure Rate %, Average Duration (ms), Human Approvals Count, Retry Count, and Execution Delays.
5. **Real-Time Broadcaster & Records/Views Persistence:** Standardized API endpoints, Socket.io `project:metrics:updated` events, and Records/Views API collection integration (`ProjectMetric` collection).

---

## 2. Domain Model & Unified Identification (STAT-01)

Every metric in the system is linked back to its tenant (`companyId`), parent container (`projectId`), triggering mini program (`programId`), specific execution run (`runId`), and optional output artifact (`resultId`).

```typescript
export type MetricSourceType = 'calculated' | 'reported' | 'estimated' | 'missing';
export type MetricQualityStatus = 'exact' | 'estimated' | 'stale' | 'missing';
export type MetricPeriod = 'daily' | 'weekly' | 'monthly' | 'total';

export interface ProjectMetric {
  metricId: string;
  companyId: string;
  projectId: string;
  programId?: string | null;
  name: string;
  key: string;
  value: number | string | boolean | null;
  unit?: string | null;
  source: MetricSourceType;
  qualityStatus: MetricQualityStatus;
  owner: string; // userId or 'system'
  period: MetricPeriod;
  periodStart?: string | null; // ISO string
  periodEnd?: string | null;   // ISO string
  remediationHint?: string | null;
  metadata?: Record<string, unknown>;
  updatedAt: string; // ISO string
}

export interface MetricSnapshot {
  snapshotId: string;
  companyId: string;
  projectId: string;
  programId?: string | null;
  runId?: string | null;
  metricId: string;
  value: number | string | boolean | null;
  qualityStatus: MetricQualityStatus;
  recordedAt: string; // ISO string
}
```

### Storage Strategy
- **Records/Views Collection (`ProjectMetric`):** Stored as records under a system-managed `ProjectMetric` collection in the Records API. This enables flexible querying, filtering by `projectId`, and seamless integration with existing frontend table/card components.
- **PostgreSQL / SQL Migrations:** Optional SQL table `project_metric_snapshots` created in `061_project_metrics.sql` for high-frequency time-series trend recording.

---

## 3. Data Quality Semaphore Classifier (STAT-02)

To avoid misleading users, every metric explicitly declares its origin (`source`) and quality level (`qualityStatus`):

| Quality Status | Visual Badge | Condition | Example |
|----------------|--------------|-----------|---------|
| `exact` | 🟢 Green | Derived directly from verified automated `ProgramRun` / `ProgramResult` output | 100% of 15 runs completed cleanly in 1,200ms |
| `estimated` | 🔵 Blue | Computed from partial datasets or manual user inputs without log trace | Estimated time savings based on user survey |
| `stale` | 🟡 Amber | Metric period has expired or no new runs recorded in >30 days | Last run completed 45 days ago |
| `missing` | ⚪ Gray | No runs executed yet; required input/data missing | Metric value `null`, hint: *"Run Mini Program 'Doc Extractor' to compute"* |

---

## 4. Aggregation Engine & Dual-Mode Trigger (STAT-02, STAT-03)

### Dual-Mode Processing Architecture

```
                       ┌─────────────────────────┐
                       │  Program Run Executed   │
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │ program:run:completed   │
                       │ program:run:failed      │
                       └────────────┬────────────┘
                                    │
            ┌───────────────────────┴───────────────────────┐
            │ (Event-Driven Outbox Listener)               │ (Manual Recalculation API)
            ▼                                               ▼
┌───────────────────────┐                       ┌───────────────────────┐
│ Recalculate Metrics   │                       │ POST /api/v1/projects │
│ for Project & Program │                       │ /:id/metrics/recalc   │
└───────────┬───────────┘                       └───────────┬───────────┘
            │                                               │
            └───────────────────────┬───────────────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │ Upsert ProjectMetrics & │
                       │ Write MetricSnapshot    │
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────────┐
                       │ Emit Socket.io Event    │
                       │ project:metrics:updated │
                       └─────────────────────────┘
```

### API Routes Architecture (`apps/api/src/domains/metrics/`)
- `GET /api/v1/projects/:projectId/metrics` — Retrieve current metric suite for a project (supports filters: `source`, `qualityStatus`, `period`).
- `GET /api/v1/projects/:projectId/metrics/history` — Retrieve historical time-series snapshots.
- `POST /api/v1/projects/:projectId/metrics/recalculate` — Trigger manual aggregation recalculation.
- `POST /api/v1/projects/:projectId/metrics/reported` — Record a user-reported metric value (`source: 'reported'`).

---

## 5. Operational Audit & Execution Metrics (STAT-03)

The metrics engine automatically computes seven operational baseline metrics for every active project:

1. **Total Runs (`total_runs`):** Total count of `ProgramRun` instances for the project.
2. **Success Rate (`success_rate_pct`):** `(completed_runs / total_runs) * 100` (`qualityStatus: exact`).
3. **Failure Rate (`failure_rate_pct`):** `(failed_runs / total_runs) * 100` (`qualityStatus: exact`).
4. **Average Duration (`avg_duration_ms`):** Average execution time in milliseconds across completed runs.
5. **Human Approvals Count (`human_approvals_count`):** Total steps requiring and receiving human approval.
6. **Retry Count (`retry_count`):** Total step/run retries logged during execution.
7. **Execution Delays (`delay_count`):** Count of runs paused or awaiting input for >24 hours.

---

## 6. Real-Time Broadcaster & Frontend Cache Invalidation

When metric recalculations complete, the API emits a WebSocket message via Socket.io to the room `project:{projectId}`:

```json
{
  "event": "project:metrics:updated",
  "projectId": "proj_12345",
  "timestamp": "2026-08-13T16:30:00.000Z",
  "metricsSummary": {
    "total_runs": 12,
    "success_rate_pct": 91.6,
    "qualityStatus": "exact"
  }
}
```

The React Query hook `useProjectMetrics(projectId)` automatically listens for `project:metrics:updated` and invalidates the query key `['projects', projectId, 'metrics']`.

---

## 7. Validation Architecture

To ensure high reliability, Phase 61 implementation will be validated against:

### Unit Tests
- `metrics.service.test.ts`: Tests metric aggregation formulas (success rate, average duration, failure rate, quality classifier).
- `metrics.quality.test.ts`: Verifies quality semaphore transitions (`exact` vs `estimated` vs `missing`).

### Integration & API Tests
- `metrics.routes.test.ts`: Endpoint GET/POST tests for fetching metrics, recording reported values, and triggering recalculations.
- `metrics.events.test.ts`: Verifies that `program:run:completed` outbox events automatically trigger metric recalculation and Socket.io broadcasts.

---

*Phase 61 Technical Research complete. Ready for planning.*
