---
phase: 49
slug: verify-core-models
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-12
---

# Phase 49 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | manual / API check |
| **Config file** | none |
| **Quick run command** | `N/A` |
| **Full suite command** | `N/A` |
| **Estimated runtime** | ~60 seconds |

---

## Sampling Rate

- **After every task commit:** N/A
- **After every plan wave:** N/A
- **Before `/gsd-verify-work`:** Manual checks complete
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 49-01-01 | 01 | 1 | CORE-01 | — | N/A | manual | `N/A` | ✅ | ⬜ pending |
| 49-01-02 | 01 | 1 | CORE-02 | — | N/A | manual | `N/A` | ✅ | ⬜ pending |
| 49-01-03 | 01 | 1 | CORE-06 | — | N/A | manual | `N/A` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Create shipment record | CORE-01 | Generic collections rely on dynamic schemas | Manually verify POST /api/v1/collections/Shipments/records |
| Build load | CORE-02 | Generic collections rely on dynamic schemas | Manually verify relation insertion |
| Manage in views | CORE-06 | Frontend generic views | Check UI collection views |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
