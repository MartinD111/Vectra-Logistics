---
phase: 67
slug: interactive-fleet-dispatch-map
status: ready
nyquist_compliant: true
wave_0_complete: true
created: 2026-09-03
---

# Phase 67 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner (`npx tsx` / Node assert) |
| **Config file** | None — native runner |
| **Quick run command** | `npx tsx apps/workspaces/src/components/maps/tracking.utils.test.ts` |
| **Full suite command** | `npx tsx apps/workspaces/src/components/maps/tracking.utils.test.ts && npm run build --prefix apps/workspaces` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run quick run command
- **After every plan wave:** Run full suite command
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 20 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 67-01-01 | 01 | 1 | TELEM-04 | T-67-01 | Validates coordinates, hub fallbacks, leg styling, and escapes HTML | unit | `npx tsx apps/workspaces/src/components/maps/tracking.utils.test.ts` | ❌ W0 | ⬜ pending |
| 67-01-02 | 01 | 1 | TELEM-04 | T-67-02 | Renders custom truck markers, corridor polylines, and rich popups | build | `npm run build --prefix apps/workspaces` | ✅ | ⬜ pending |
| 67-02-01 | 02 | 2 | TELEM-04 | T-67-03 | Displays unlocated loads drawer with missing GPS status badges | build | `npm run build --prefix apps/workspaces` | ✅ | ⬜ pending |
| 67-02-02 | 02 | 2 | TELEM-04 | T-67-02 | Integrates Map tab & split view in /dispatch with selection sync | build | `npm run build --prefix apps/workspaces` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/workspaces/src/components/maps/tracking.utils.test.ts` — unit test suite for coordinate filtering, corridor polyline leg classification, hub centroid fallbacks, and XSS sanitization

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real-time Map Marker Move & Popup Inspect | TELEM-04 | Browser WebSocket & Leaflet UI | Open `/dispatch`, switch to Map or Split view, click a vehicle marker, observe tachograph ring, click "Inspect Load" to verify drawer opens |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 20s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-09-03