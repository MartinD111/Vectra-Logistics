# Phase 85: Auto-Publishing Workflow - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-09-28
**Participants:** User & Antigravity GSD Agent
**Phase:** 85 - Auto-Publishing Workflow (SPOT-03)

---

## Gray Areas Selected for Discussion
1. Trigger & auto-publishing eligibility
2. Exchange selection & multi-posting strategy
3. Margin ceiling & safety semaphore guardrails
4. External posting persistence & load lifecycle

---

## Area 1: Trigger & auto-publishing eligibility

### Q1: When the internal carrier waterfall cascade exhausts, how should the auto-publishing trigger behave?
- **Options presented:**
  1. (Recommended) Automatic fallback with workspace opt-in: Automatically publish to the spot market if enabled in tenant settings; if disabled or unconfigured, fall back to manual review queue.
  2. Always publish if any spot exchange is configured, with an optional per-load 'auto_spot_publish: false' opt-out flag.
  3. Manual review gate: Do not auto-publish directly; route to manual review with a prominent 1-click 'Publish to Spot Market' dispatcher action.
- **User's choice:** (Recommended) Automatic fallback with workspace opt-in: Automatically publish to the spot market if enabled in tenant settings; if disabled or unconfigured, fall back to manual review queue.
- **Rationale:** Preserves the safe Phase 81 fallback behavior (D-03) for workspaces not yet using spot market exchanges or when disabled, while delivering a fully automated handoff when configured and enabled.

---

## Area 2: Exchange selection & multi-posting strategy

### Q2: If a workspace has both Timocom and Transporeon configured, how should exchange selection work?
- **Options presented:**
  1. (Recommended) Simultaneous multi-exchange posting: Publish to all active/configured spot exchanges (e.g. both Timocom and Transporeon) to maximize coverage.
  2. Tenant default provider: Workspaces configure a single primary exchange (e.g. Timocom) for auto-publishing.
  3. Cascading provider waterfall: Publish to primary exchange first, then secondary exchange after a timeout if still unmatched.
- **User's choice:** (Recommended) Simultaneous multi-exchange posting: Publish to all active/configured spot exchanges (e.g. both Timocom and Transporeon) to maximize coverage.
- **Rationale:** Maximizes load visibility across fragmented carrier networks in Europe, accelerating time-to-cover for urgent unmatched loads.

---

## Area 3: Margin ceiling & safety semaphore guardrails

### Q3: How should Phase 84 live rate intelligence and margin semaphores govern auto-publishing?
- **Options presented:**
  1. (Recommended) Strict margin gate: If Phase 84 rate intelligence returns an 'unfavorable' semaphore (margin < 10%), block auto-publishing and route to manual review with 'SPOT_MARGIN_VIOLATION'.
  2. Publish capped at margin ceiling: Always publish, but cap the offered rate at maxTenderCapEur (Revenue * (1 - Min Margin)) so external carriers cannot erode margin.
  3. Configurable threshold: Allow workspaces to define custom minimum margin % for auto-publishing, with option to bypass margin safety checks.
- **User's choice:** (Recommended) Strict margin gate: If Phase 84 rate intelligence returns an 'unfavorable' semaphore (margin < 10%), block auto-publishing and route to manual review with 'SPOT_MARGIN_VIOLATION'.
- **Rationale:** Core system value: dispatchers must never commit to unprofitable loads. If market benchmark indicates negative or razor-thin margin, human dispatcher oversight is mandatory before publishing publicly.

---

## Area 4: External posting persistence & load lifecycle

### Q4: How should spot market postings and their lifecycle be persisted in the database?
- **Options presented:**
  1. (Recommended) Dedicated 'spot_market_postings' table: Track external posting IDs, provider, posted rate, status ('published', 'withdrawn', 'booked'), set load tender_status to 'spot_market', and auto-withdraw if cancelled/covered.
  2. Extend 'load_tenders' table: Insert a synthetic tender record with carrier_scac = 'TIMOCOM'/'TRANSPOREON' and status = 'offered'.
  3. Load JSONB props only: Store spot posting IDs and status directly in the load record's props without adding a new database table.
- **User's choice:** (Recommended) Dedicated 'spot_market_postings' table: Track external posting IDs, provider, posted rate, status ('published', 'withdrawn', 'booked'), set load tender_status to 'spot_market', and auto-withdraw if cancelled/covered.
- **Rationale:** Clean data model with dedicated indexes for multi-exchange synchronization, audit trails, and automatic withdrawal hooks without polluting internal carrier tender history. Also sets up the foundation for Phase 86's "Spot Market" Kanban lane.
