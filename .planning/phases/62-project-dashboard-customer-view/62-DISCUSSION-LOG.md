# Phase 62: Project Dashboard & Customer View - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-13
**Phase:** 62-project-dashboard-customer-view
**Areas discussed:** Layout & Surface Structure, Proof & Artifact Navigation, Filter Bar & Saved Presets, Project-Type Tailoring

---

## Layout & Surface Structure

| Option | Description | Selected |
|--------|-------------|----------|
| Dual-surface | Available both as the main Command Center tab on global /dashboard and as an Overview tab on /projects/[id] | ✓ |
| Global Dashboard only | Primary tab on workspace /dashboard summarizing all projects | |
| Per-Project Page only | Overview dashboard tab inside individual /projects/[id] pages | |

| Option | Description | Selected |
|--------|-------------|----------|
| High-priority Top Banner | 'Action Required / Roadblocks' section with direct approval buttons and retry triggers | ✓ |
| Inline Card Badges | Warning icons and status badges within project summary cards | |
| Dedicated Side Drawer | Collapsible 'Alerts & Approvals' drawer panel on the right | |

| Option | Description | Selected |
|--------|-------------|----------|
| Metric Cards Grid | Cards featuring progress bar %, 4-state Quality Badges (exact/estimated/stale/missing), and trend indicators | ✓ |
| Metric Data Table | Compact table rows with inline semaphores and recalculate actions | |

---

## Proof & Artifact Navigation

| Option | Description | Selected |
|--------|-------------|----------|
| Slide-over Inspector Drawer | Right slide-over panel showing step logs, proof documents, and citations without leaving dashboard context | ✓ |
| Full-page Navigation | Direct links jumping to /programs/[id]/run, /projects/[id], or page blocks | |
| Modal Overlays | Centered modal windows for inspecting execution logs and generated output files | |

| Option | Description | Selected |
|--------|-------------|----------|
| Full Verification Chain | Brief excerpt, blueprint plan steps, run log timestamps, output files/attachments, and source citations | ✓ |
| Output & Logs Only | Execution duration, status, log output text, and generated file download links | |

---

## Filter Bar & Saved Presets

| Option | Description | Selected |
|--------|-------------|----------|
| Comprehensive Multi-Criteria Bar | Filter by Project, Owner, Project Status, Metric Quality Semaphore (exact/estimated/stale/missing), and Time Period | ✓ |
| Basic Filter Bar | Filter by Project, Owner, and Status only | |

| Option | Description | Selected |
|--------|-------------|----------|
| URL Query Params + Preset Buttons | Filters persist in URL bar for shareable views, with quick presets ('Roadblocks', 'My Active', 'Missing Data') | ✓ |
| Local State Only | Filter state stays in local React component state | |

---

## Project-Type Tailoring

| Option | Description | Selected |
|--------|-------------|----------|
| Operating Model Template Widgets | Shared core metrics & status, with domain-tailored widget sub-panels based on project operating template | ✓ |
| Uniform Layout | Standard fixed dashboard layout identical for all project types | |

| Option | Description | Selected |
|--------|-------------|----------|
| Executive / Customer View Toggle | Switch between Full Operator Mode (all internal logs, retries, worker IDs) and Clean Customer View (high-level milestones, verified metrics, proof docs) | ✓ |
| Unified View | Single mode showing all operational data and metrics together | |

---

## the agent's Discretion

Exact CSS grid gap and layout styling, drawer transition animations, and sub-component helper function names.

## Deferred Ideas

None — discussion stayed strictly within phase scope.
