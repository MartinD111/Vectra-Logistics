# Vectra Market Pilot Onboarding Guide

**Document Version:** 1.0  
**Target Milestone:** v9.0 AI Project Programs & Dashboards  
**Audience:** Pilot Tenant Administrators, Lead Operators, Customer Stakeholders  

---

## 1. Overview & Objectives

The Vectra Market Pilot validates the first complete commercial workflow:
$$\text{Customer Input + Attachments} \longrightarrow \text{AI Discuss} \longrightarrow \text{AI Plan} \longrightarrow \text{Approved Mini Program} \longrightarrow \text{Execution Run} \longrightarrow \text{Results + Live Dashboard Metrics}$$

This guide outlines the end-to-end operational procedure for onboarding pilot tenants, provisioning workspaces, establishing trust boundaries, and completing the first program lifecycle.

---

## 2. Tenant & Workspace Provisioning

### 2.1 Workspace Initialization
1. Navigate to `/setup` or the tenant administration console.
2. Provide legal company name (e.g. `Pilot Logistics Europe d.o.o.`), contact owner, and timezone.
3. Configure the active workspace modules:
   - **Active Modules:** `dashboard`, `records` (CRM), `programs`, `documents`.
   - **Deferred Modules (`Coming Soon`):** `fleet`, `marketplace`, `dispatch`, `routes` are marked *Coming Soon* with zero mock interaction.

### 2.2 Role Assignment & Access Control
Assign platform roles according to operational responsibilities:
- **Operator (Lead Dispatcher / Program Creator):** Full access to create projects, run AI discovery, configure blueprints, trigger executions, and resolve roadblocks.
- **Customer View (Client Stakeholder):** Read-only visibility into verified results, documents, and KPI semaphores via the `<CustomerViewToggle />`. Technical stack traces and internal roadblocks are hidden automatically.

---

## 3. Document & Brief Intake Procedure

### 3.1 Project Initialization
1. Go to `/projects` and click **New Project**.
2. Assign a descriptive title (e.g. *Quarterly Rate Sheet Parsing & Tariff Audit*).
3. Select the operating model template (`generic` or `logistics`).

### 3.2 Attaching Source Documentation
Upload original customer-provided materials:
- Freight rate schedules (`.xlsx` or `.csv`).
- Transport orders and bill of lading documents (`.pdf`).
- Carrier rate tenders or contract terms.
- Structured notes from initial customer intake meetings.

---

## 4. AI Discovery & Discuss Step

1. **Intake Analysis:** The AI engine analyzes uploaded attachments, extracting line items, origin/destination zones, currencies, and special surcharges.
2. **Interactive Clarification (`discuss`):**
   - The AI surfaces ambiguities (e.g., conflicting fuel surcharge formulas or missing destination zip codes).
   - Operators answer or resolve clarifications directly within the discussion interface.
3. **Context Confirmation:** Once resolved, the agreed-upon project context is locked into `CONTEXT.md` as the authoritative source for downstream planning.

---

## 5. Blueprint Review & Human-in-the-Loop Approval

1. **AI Program Blueprint Generation:**
   - The AI designs a multi-step mini program using validated platform blocks:
     - `file-input` $\rightarrow$ `transform` $\rightarrow$ `table` $\rightarrow$ `export`.
2. **Review Gate:**
   - Operators inspect data transformations, column mappings, and verification rules.
   - For high-stakes actions (e.g. updating accounting records or exporting client billing files), ensure the **Human-in-the-loop** approval flag is active (`requiresHumanApproval: true`).
3. **Approval:** Click **Approve Blueprint** to transition the program from `draft` to `approved`.

---

## 6. Program Run & Result Extraction

1. **Launch Program:** Navigate to `/programs/:id/run` or launch directly from the project command center.
2. **Live Execution Tracking:**
   - View step-by-step progress, duration, and processed row counts in real-time.
   - If an approval gate triggers, review the pending action in `ApprovalGateModal` and grant approval.
3. **Artifact Generation:**
   - Results are automatically published to Records collections, downloadable as clean Excel spreadsheets or signed PDFs, and logged in the immutable audit trail.

---

## 7. Command Center & Metrics Review

1. **Project Command Center (`/projects/:id`):**
   - Verify that all operational KPIs (`total_runs`, `success_rate_pct`, `extraction_accuracy`) reflect the run.
   - Confirm that the `MetricQualityBadge` displays **Exact** (green) status.
2. **Global Command Center (`/dashboard`):**
   - The high-priority **Roadblocks Banner** shows *"All clear — no blockers or pending approvals."*
   - Toggle to **Customer View** to verify that client-facing summaries display cleanly without internal debugging data.
