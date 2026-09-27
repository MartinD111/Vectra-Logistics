---
phase: 77
slug: interactive-consolidation-hub-route-preview-in-dispatch
status: ready
nyquist_compliant: true
wave_0_complete: false
created: 2026-09-27
---

# Phase 77 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner with `ts-node/register` (`scripts/test-web.mjs`) + TypeScript compiler |
| **Config file** | `apps/workspaces/tsconfig.json` |
| **Quick run command** | `node scripts/test-web.mjs ConsolidationHub` |
| **Full suite command** | `node scripts/test-web.mjs ConsolidationHub LiveTrackingMap && npm run typecheck:web` |
| **Estimated runtime** | ~12 seconds |

---

## Sampling Rate

- **After every task commit:** Run `node scripts/test-web.mjs ConsolidationHub`
- **After every plan wave:** Run `node scripts/test-web.mjs ConsolidationHub LiveTrackingMap && npm run typecheck:web`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 77-01-01 | 01 | 1 | LTL-08 | T-77-01 | Type-safe API client for bundle, applyBundle, applySuggestion | typecheck | `npm run typecheck:web` | ✅ | ⬜ pending |
| 77-01-02 | 01 | 1 | LTL-08, LTL-09 | T-77-02 | Unit test suite for capacity gauge percentages, color thresholds, and detour point projection | unit | `node scripts/test-web.mjs ConsolidationHub` | ❌ W0 | ⬜ pending |
| 77-02-01 | 01 | 2 | LTL-10 | T-77-03 | Drag-and-drop stop reordering in dual modes (server-backed & draft stateless) | unit | `node scripts/test-web.mjs ConsolidationHub` | ✅ | ⬜ pending |
| 77-02-02 | 01 | 2 | LTL-09 | T-77-04 | Interactive map preview polylines, detour pins, and floating HUD overlay | typecheck | `npm run typecheck:web` | ✅ | ⬜ pending |
| 77-03-01 | 01 | 3 | LTL-08, LTL-10 | T-77-05 | Consolidation Hub drawer with capacity gauges, ranked insertions, bundles, and 403 credit block alert | unit | `node scripts/test-web.mjs ConsolidationHub` | ❌ | ⬜ pending |
| 77-03-02 | 01 | 3 | LTL-08, LTL-09 | T-77-06 | Dispatch page toolbar button, hub toggle, and synchronized map preview state | typecheck | `npm run typecheck:web` | ✅ | ⬜ pending |
| 77-04-01 | 01 | 4 | LTL-08, LTL-09, LTL-10 | T-77-07 | End-to-end frontend typecheck and regression test suite | full | `node scripts/test-web.mjs ConsolidationHub LiveTrackingMap && npm run typecheck:web` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/workspaces/src/components/dispatch/ConsolidationHub.test.ts` — unit test suite for:
  1. Multi-dimensional capacity percentage calculation & color threshold derivation (<70% emerald, 70-90% amber, >90% rose)
  2. Route preview stop mapping & detour leg ordering
  3. Stateless stop reordering logic for draft freight bundles

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Leaflet Map Detour Rendering & Hover Sync | LTL-09 | Browser Canvas & Leaflet Layer rendering | In `/dispatch`, click `⚡ LTL Consolidation Hub`, hover over an opportunity card, verify base route fades and dashed indigo detour polyline appears with numbered pins and floating HUD. |
| Drag-and-Drop Waypoint Sequencing | LTL-10 | Browser Pointer Events & @dnd-kit gestures | In Hub drawer, expand waypoint sequence on a candidate bundle, drag stop #2 to position #1 using `GripVertical` handle, verify sequence updates smoothly in local state without network error. |
| One-Click Commit with Credit-Risk Guard | LTL-08 | API integration & modal response | Click "Commit to Dispatch Queue" on a bundle with an over-limit client. Verify prominent red alert banner displays HTTP 403 credit error without crashing or navigating away. |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-27
