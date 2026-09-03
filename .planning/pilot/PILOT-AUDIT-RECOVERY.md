# Vectra Market Pilot Audit & Incident Recovery Runbook

**Document Version:** 1.0  
**Target Milestone:** v9.0 AI Project Programs & Dashboards  
**Audience:** Platform Operators, Support Engineers, Technical Leads  

---

## 1. Audit Trail Inspection

Every execution event, human decision, and metric calculation within the pilot environment is durably recorded for transparency and compliance.

### 1.1 Inspector Drawer Navigation
- In the global Command Center (`/dashboard`) or Project Overview (`/projects/:id`), click any entity card or blockage item to open the slide-over **Inspector Drawer** (`width: 480px`).
- The drawer provides five audit sections:
  1. **Entity Overview:** Project and program provenance.
  2. **Plan Steps:** Canonical blueprint steps with verification status.
  3. **Run Log Timestamps:** Detailed start timestamps, duration (ms), and step statuses.
  4. **Source Citations:** Direct references linking calculations to uploaded source documents.
  5. **Metric Quality Semaphores:** Data quality classification and remediation hints.

### 1.2 Database Audit Inspection
To verify database consistency directly:
```sql
-- Check program execution logs and human approvals
SELECT id, program_id, status, error, started_at, completed_at
FROM program_runs
WHERE project_id = 'PROJECT_UUID'
ORDER BY started_at DESC;

-- Inspect activity audit trail
SELECT verb, actor_id, target_id, details, created_at
FROM activity_events
WHERE company_id = 'COMPANY_UUID'
ORDER BY created_at DESC
LIMIT 50;
```

---

## 2. Human-in-the-Loop Approvals (`status='awaiting_approval'`)

### 2.1 Approval Identification
When a program step with `requiresHumanApproval: true` is encountered, execution halts safely.
- Surfaced immediately in the **Roadblocks Banner** with violet accent: *"Action Required: Step requires authorization"*.
- In `dashboardService`, flagged as a pending approval blockage.

### 2.2 Approval Authorization Procedure
1. Click **Approve Run** in the Roadblocks Banner to inspect the proposed operation.
2. Review the input payload, generated draft data, and downstream consequences.
3. If confirmed, click **Authorize Execution**; the worker resumes execution from the suspended state.
4. If rejected, provide feedback or cancel the run to allow blueprint adjustments.

---

## 3. Failure Diagnosis & Retry Procedures (`status='failed'`)

### 3.1 Failure Identification
Failed program runs trigger a red alert in the **Roadblocks Banner**.
In Operator View, error diagnostics display the failing block, input parameters, and technical error description.

### 3.2 Safe Retry Workflow
1. In the Roadblocks Banner, click **Retry Run**.
2. A confirmation dialog appears:
   > *"This will re-execute the failed program run. Any previous output will be superseded."*
3. Confirming initiates a clean re-execution with identical inputs and records a new retry event in `project_metrics`.
4. If failure persists, inspect the uploaded source files for encoding corruption or column structure variations.

---

## 4. Data Quality Remediation (`qualityStatus='missing'` | `'stale'`)

### 4.1 Missing Quality State
- **Trigger:** Metric is defined in project specifications, but zero successful runs have generated output data yet (`value: null`).
- **Banner Appearance:** Amber left border: *"Action Required: Metric quality is missing"*.
- **Remediation Action:** Click **Resolve Issue** on the blockage item. Follow the provided `remediationHint` (e.g. *"Run Program X to compute this metric"*).

### 4.2 Stale Quality State
- **Trigger:** Metric was computed more than 24 hours ago and requires fresh daily/weekly calculation.
- **Remediation Action:** In the metric card, click **Recalculate Metrics**. This issues a `POST /api/v1/projects/:id/metrics/recalculate` call, refreshes the dataset snapshots, and broadcasts the updated quality status via WebSockets.

---

## 5. Emergency Rollback & Tenant Recovery

1. **Stuck Program Execution:**
   If a worker job hangs, execute cancelation via the programs API or update `program_runs SET status = 'cancelled' WHERE id = 'RUN_UUID' AND status = 'running'`.
2. **Data Reset for Clean Pilot Iteration:**
   To re-run a pilot scenario from scratch without affecting other workspaces:
   - Archive the active pilot project (`PATCH /api/v1/projects/:id` with `archived_at = NOW()`).
   - Create a fresh project via `/projects` and re-import test documents.
