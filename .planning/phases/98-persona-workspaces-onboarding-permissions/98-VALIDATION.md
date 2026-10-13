---
phase: 98
slug: persona-workspaces-onboarding-permissions
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-10-08
---

# Phase 98 — Validation Strategy

> Per-phase validation contract for planning feedback. No tests were run while preparing this plan.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Node.js built-in test runner for API; repository test scripts for API and Workspaces |
| **Config file** | `apps/api/package.json`, root `package.json`; no browser E2E configuration found |
| **Quick run command** | `node --require ts-node/register --test src/<focused-file>.test.ts` from `apps/api`; `npm run test:web -- <filter>` for Workspaces |
| **Full suite command** | `npm test`, `npm run test:web`, `npm run build:api`, `npm run build:workspaces` |
| **Estimated runtime** | Measure when the first focused suite is introduced; current scripts do not document runtime |

---

## Sampling Rate

- **After every task commit:** Run the narrow API or Workspaces check identified in that plan task.
- **After every plan wave:** Run the relevant API and Workspaces suites plus the corresponding build commands.
- **Before `/gsd:verify-work`:** Run full repository API and web test scripts and both API/Workspaces builds; complete mobile browser UAT and provider sandbox checks.
- **Max feedback latency:** Target ≤120 seconds for each focused suite; measure on the first run and split the check if it exceeds the target.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 98-01-01 | 01 | 1 | ROLE-02, SAFE-01 | T-98-01 | Multiple assigned roles and one primary role persist; role revocation invalidates a pre-existing HTTP token and socket session through phase 94.1; tenant scoping remains enforced; legacy roles are not silently escalated. | API/DB + HTTP/socket integration | `npm test --workspace @vectra/api` (focused role/migration/session tests) | ❌ W0 | ⬜ pending |
| 98-01-02 | 01 | 1 | ROLE-02, SAFE-01 | T-98-01 | Direct API calls enforce the explicit capability matrix; viewer mutations and cross-tenant requests return denial. | API integration | `npm test --workspace @vectra/api` (focused capability tests) | ❌ W0 | ⬜ pending |
| 98-01-03 | 01 | 1 | ROLE-02 | T-98-02 | Driver task reads are scoped through a verified user-to-driver binding; changing a task or driver ID cannot reveal another driver's task. | API/DB integration | `npm test --workspace @vectra/api` (focused driver-scope tests) | ❌ W0 | ⬜ pending |
| 98-02-01 | 02 | 2 | ROLE-01, ROLE-03 | T-98-03 | Company type is stored separately from roles and presets; setup applies selected presets without duplicate workspace creation or demo records. | API/DB integration | `npm test --workspace @vectra/api` (focused signup/setup tests) | ❌ W0 | ⬜ pending |
| 98-02-02 | 02 | 2 | ROLE-03, UX-02 | T-98-03 | New tenant setup routes to the member's primary-role home and reuses the existing workspace/collection model; radio/checkbox steps and route state are covered. | API/state test + browser UAT | `npm test --workspace @vectra/api`; `npm run test:web -- setupFlow`; `npm run build:workspaces` | ❌ W0 | ⬜ pending |
| 98-03-01 | 03 | 3 | ROLE-01 | T-98-04 | View preferences accept only assigned views, persist after reload, default by primary role, and fall back deterministically with a polite live-region notice after revocation. | API/component | `npm test --workspace @vectra/api`; `npm run test:web -- active-view` | ❌ W0 | ⬜ pending |
| 98-03-02 | 03 | 3 | ROLE-02, ROLE-03, UX-02 | T-98-04 | Desktop and 360px mobile expose the same authorized key modules; navigation has a visible close control, focus containment/return, Escape, visible focus, and no overflow. | Component/browser UAT | `npm run test:web -- active-view`; manual browser UAT at 360px | ❌ W0 | ⬜ pending |
| 98-04-01 | 04 | 3 | ROLE-04 | T-98-05 | Verification/reset messages use a configured transactional provider; provider failure never reports delivery success and public responses do not enumerate accounts. | API/provider contract | `npm test --workspace @vectra/api` (provider contract and route tests) | ❌ W0 | ⬜ pending |
| 98-04-02 | 04 | 3 | ROLE-04, SAFE-01 | T-98-05 | Concurrent token consumption has one winner; password/session changes commit atomically; old sessions and sockets lose authority. | Two-connection DB + HTTP/socket integration | `npm test --workspace @vectra/api` (token race and session tests) | ❌ W0 | ⬜ pending |
| 98-04-03 | 04 | 3 | ROLE-04, UX-02 | T-98-05 | Verification, resend, forgot-password, and reset screens show neutral success/error states without raw provider details or token values; fields are labelled and statuses announced. | State test/browser UAT | `npm run test:web -- authLifecycleState`; manual auth-flow UAT | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Confirm the final phase 94.1 session revocation and socket authority APIs before adding reset- or membership-change revocation.
- [ ] Resolve the legacy `carrier`/`shipper` mapping before backfilling those legacy role holders or granting new privileges to them; canonical Phase 98 roles may proceed under the explicit role matrix. Approve the trusted user-to-driver binding before enabling driver task access.
- [ ] Select the deployment's transactional email provider and configure a sandbox or test account; no general sender was found in the inspected repository.
- [ ] Add focused API/DB and Workspaces component tests alongside implementation tasks; no new test framework or browser E2E framework is currently configured.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Header view switcher and authorized navigation fit at 360px and keep all permitted key modules reachable | ROLE-01, ROLE-03, UX-02 | Existing repository scripts do not provide browser E2E coverage for responsive layout or focus behavior. | Sign in as dispatcher, driver, viewer, and a multi-role member; inspect header and mobile menu at 360px, keyboard navigate, switch views, and verify routes remain role-filtered. |
| Verification and password-reset link delivery | ROLE-04 | Provider mocks verify payloads and failure handling, not provider acceptance or actual message delivery. | Use the configured provider sandbox; request verification and reset links, open them, confirm one-time use and sign-in result. |
| Provider failure state and neutral account responses | ROLE-04 | Requires observing UI copy and provider failure behavior in an auth browser flow. | Force a provider failure and compare known/unknown-address responses; ensure failure is visible without account enumeration or a false sent claim. |
| First-tenant setup steps and responsive states | ROLE-03, UX-02 | The repository has no browser E2E runner for radio/checkbox semantics, progress, summary, and 360px layout. | At desktop and 360px, choose one company type, multiple/zero presets, inspect progress and summary, exercise skip/retry, and confirm dispatcher→Dispatch and driver→My Tasks with no horizontal scrolling. |
| Mobile drawer keyboard semantics | ROLE-03, UX-02 | Responsive drawer focus containment and return require browser interaction. | At 360px open the authorized module drawer, verify visible close button, accessible name, focus containment, Escape close, focus return, polite view-change notice, and reachable entitled modules. |
| Auth field/accessibility states | ROLE-04, UX-02 | Label association, live regions, and focus order need browser or assistive-technology inspection. | Verify every auth field has a visible label and linked error; success is polite, validation/provider failures assertive; navigate with keyboard through sign-in, verify, resend, forgot-password, and reset. |

---

## Validation Sign-Off

- [x] Every plan task has a focused automated check or an explicit Wave 0 prerequisite.
- [x] Sampling continuity: no three consecutive tasks lack automated verification.
- [x] Wave 0 covers missing provider, legacy-role mapping, driver-binding, and session-authority prerequisites.
- [x] No watch-mode flags are used.
- [ ] Focused feedback latency is measured during execution; target is ≤120 seconds.
- [x] `nyquist_compliant: true` set after plan checker confirmed the final task map.

**Approval:** approved 2026-10-08; execution-time latency measurement remains pending.
