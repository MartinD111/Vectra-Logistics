---
wave: 3
depends_on:
  - 02-PLAN.md
autonomous: true
requirements:
  - PILOT-02
files_modified:
  - .planning/pilot/PILOT-ONBOARDING.md
  - .planning/pilot/PILOT-AUDIT-RECOVERY.md
  - .planning/pilot/PILOT-FEEDBACK.md
must_haves:
  - Comprehensive onboarding SOP covering pilot tenant setup, document intake, and first program execution.
  - Audit and recovery runbook covering audit trails, approvals, error troubleshooting, and retry workflows.
  - Standardized feedback template and v10.0 backlog prioritization matrix.
---

# Phase 63: Coming Soon Surface & Market Pilot - Wave 3 Pilot Operational Suite

<task>
  <read_first>
    - .planning/PROJECT.md
    - .planning/REQUIREMENTS.md
    - .planning/ROADMAP.md
  </read_first>
  <action>
    Create `.planning/pilot/PILOT-ONBOARDING.md`.
    Document the complete standard operating procedure (SOP) for launching a pilot tenant:
    1. Tenant & Workspace Provisioning (company registration, workspace initialization).
    2. Role Assignment (Operator vs. Customer View permissions).
    3. Document & Brief Intake (uploading rate sheets, carrier manifests, invoice specs).
    4. AI Discovery & Discuss Step (validating requirements, resolving open questions).
    5. Blueprint Review & Approval (inspecting block pipeline, setting human-in-the-loop flags).
    6. Program Run & Result Extraction (executing data extractor / generator).
    7. Command Center & Metrics Review (monitoring live KPIs and quality semaphores on dashboard).
  </action>
  <acceptance_criteria>
    - `.planning/pilot/PILOT-ONBOARDING.md` contains `Tenant & Workspace Provisioning`
    - `.planning/pilot/PILOT-ONBOARDING.md` contains `AI Discovery`
    - `.planning/pilot/PILOT-ONBOARDING.md` contains `Human-in-the-loop`
    - `.planning/pilot/PILOT-ONBOARDING.md` contains `Command Center`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - .planning/phases/60-gsd-execute-skill-program-runtime/60-CONTEXT.md
    - .planning/phases/61-statistics-metrics-data-plane/61-CONTEXT.md
  </read_first>
  <action>
    Create `.planning/pilot/PILOT-AUDIT-RECOVERY.md`.
    Document operational guidelines for auditing and incident recovery during the pilot:
    1. Audit Trail Inspection (using `InspectorDrawer`, checking `program_runs` timestamps and `activity_events`).
    2. Human-in-the-loop Approvals (handling `status='awaiting_approval'`, reviewing execution payloads before granting consent).
    3. Failure Diagnosis & Retry Procedures (handling `status='failed'`, reviewing step error stack traces, executing superseded reruns).
    4. Data Quality Remediation (resolving `qualityStatus='missing'` or `'stale'`, manual metric recalculation triggers).
    5. Emergency Rollback & Recovery Procedures.
  </action>
  <acceptance_criteria>
    - `.planning/pilot/PILOT-AUDIT-RECOVERY.md` contains `Audit Trail Inspection`
    - `.planning/pilot/PILOT-AUDIT-RECOVERY.md` contains `awaiting_approval`
    - `.planning/pilot/PILOT-AUDIT-RECOVERY.md` contains `Failure Diagnosis`
    - `.planning/pilot/PILOT-AUDIT-RECOVERY.md` contains `qualityStatus='missing'`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - .planning/ROADMAP.md
  </read_first>
  <action>
    Create `.planning/pilot/PILOT-FEEDBACK.md`.
    Document the feedback framework and milestone v10.0 prioritization backlog:
    1. Quantitative Pilot Metrics Scorecard:
       - Run success rate target (> 90%).
       - Average cycle time from intake to result.
       - User intervention rate (% of runs requiring manual fixes).
    2. Qualitative Questionnaire:
       - AI discuss/plan understanding accuracy.
       - Customer view clarity vs operator complexity.
       - Roadblocks banner responsiveness.
    3. Failure Mode Taxonomy:
       - Input parsing errors, timeout issues, schema mismatches.
    4. Milestone v10.0 Candidate Backlog:
       - Carrier EDI & direct telematics integration.
       - Dispatch optimization vertical slice.
       - Commercial external program marketplace.
  </action>
  <acceptance_criteria>
    - `.planning/pilot/PILOT-FEEDBACK.md` contains `Quantitative Pilot Metrics`
    - `.planning/pilot/PILOT-FEEDBACK.md` contains `Failure Mode Taxonomy`
    - `.planning/pilot/PILOT-FEEDBACK.md` contains `Milestone v10.0 Candidate Backlog`
  </acceptance_criteria>
</task>
