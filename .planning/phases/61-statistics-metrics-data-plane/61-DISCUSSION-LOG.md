# Phase 61: Statistics & Metrics Data Plane - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-13
**Phase:** 61-statistics-metrics-data-plane
**Areas discussed:** Metric Schema & Persistence Model, Aggregation & Computation Engine, Data Quality Classification & Missing Data, Operational Audit & Execution Metrics

---

## Area 1: Metric Schema & Persistence Model

| Option | Description | Selected |
|--------|-------------|----------|
| Unified DB Collection in Records/Views API | Extends existing Records API (ProjectMetric records) for seamless integration with frontend query hooks and custom views | ✓ |
| Dedicated PostgreSQL Migration & Tables | Create explicit project_metrics, metric_definitions, and metric_snapshots tables via SQL migrations | |
| Hybrid | Dedicated SQL tables for raw metric series/snapshots + Records API facade for user views | |

| Option | Description | Selected |
|--------|-------------|----------|
| Standardized Metric Metadata Contract | Each metric includes metricId, projectId, programId, name, source (calculated\|reported\|estimated\|missing), owner (userId or system), period, and updatedAt | ✓ |
| Flexible Key-Value Attributes | Store metrics as free-form JSONB payloads on Project/Run entities without a strict schema | |

**User's choice:** Unified DB Collection in Records/Views API + Standardized Metric Metadata Contract.

---

## Area 2: Aggregation & Computation Engine

| Option | Description | Selected |
|--------|-------------|----------|
| Dual Mode | Event-driven updates on run completion + on-demand manual recalculation endpoint (POST /api/v1/projects/:id/metrics/recalculate) | ✓ |
| Event-Driven & Outbox Integration | Hook into program:run:completed / program:run:failed events & outbox to recalculate project stats immediately upon run completion | |
| On-Demand Aggregation on Request | Compute statistics dynamically whenever API/Dashboard requests metrics, with Redis TTL caching | |

| Option | Description | Selected |
|--------|-------------|----------|
| Periodic & Run-Triggered Snapshots | Record metric snapshots on every program run completion and at period boundaries (daily/weekly/monthly) | ✓ |
| Latest Value Only | Keep only current cumulative totals without historical trend snapshots | |

**User's choice:** Dual Mode + Periodic & Run-Triggered Snapshots.

---

## Area 3: Data Quality Classification & Missing Data

| Option | Description | Selected |
|--------|-------------|----------|
| 4-State Quality Semaphore | Explicit status indicator (exact = verified from automated run results, estimated = partial/extrapolated data, stale = outdated timeframe, missing = no data available) | ✓ |
| Binary Status | verified vs unverified | |
| Confidence Score Percentage (0-100%) | Calculate a numeric confidence score based on data completeness | |

| Option | Description | Selected |
|--------|-------------|----------|
| Explicit Missing State with Fallback Hints | Return source: 'missing', qualityStatus: 'missing', value null, and actionable remediation hint (e.g., 'Run Program X to generate this metric') | ✓ |
| Default to 0 / Blank | Omit missing metric fields or return 0 | |

**User's choice:** 4-State Quality Semaphore + Explicit Missing State with Fallback Hints.

---

## Area 4: Operational Audit & Execution Metrics

| Option | Description | Selected |
|--------|-------------|----------|
| Core Operational Metrics Suite | Total Runs, Success Rate %, Failure Rate %, Average Duration (ms), Human Approvals Count, Retry Count, and Execution Delays | ✓ |
| Extended Analytics | Core Suite + Step-level bottleneck analysis (slowest step per program) and error breakdown taxonomy | |
| Minimal Execution Stats | Only Total Runs and Success Rate % | |

| Option | Description | Selected |
|--------|-------------|----------|
| WebSockets Event Broadcaster | Emit project:metrics:updated events via Socket.io when run completions alter project-level statistics | ✓ |
| Polling Only | Clients poll /api/v1/projects/:id/metrics periodically or on tab focus | |

**User's choice:** Core Operational Metrics Suite + WebSockets Event Broadcaster.

---

## the agent's Discretion

Database collection naming, Redis caching TTLs for read queries, and exact chart payload aggregation helper routines are left to planner/developer discretion.

## Deferred Ideas

None — discussion stayed strictly within phase scope.
