# Codebase Concerns

**Analysis date:** 2026-10-08
**Evidence:** current source, static UI/auth/product-path audit under GSD quick 261008-bpf. See `.planning/audits/2026-10-08-UI-UX.md` for scenarios, persona/task matrix and acceptance criteria. Join companion backend/integration/operations audit findings when setting release gates.

## Confirmed workflow defects — fix before pilot

| ID / priority | Defect and user impact | Evidence | Required outcome |
| --- | --- | --- | --- |
| UX-01 / P1 | Quick Assign reports success but does not assign the existing collection load. Full builder uses the correct path. | `apps/workspaces/src/app/(routes)/dispatch/page.tsx:1093`; `apps/workspaces/src/components/projectPage/LoadAssignmentModal.tsx:75` omits load_id; `apps/api/src/domains/actions/actions.handlers.ts:83` mutates only with load_id, fallback `:111` has load_id:null. | Both UI entry points invoke the canonical assignment service for the same persisted ID; lifecycle/equipment confirmed after refresh; failed/queued/running do not mean completed. |
| UX-02 / P1 | No seeded workspace preset enables Dispatch although the feature exists. Fresh companies cannot navigate there through the sidebar. | `database/migrations/003_workspaces_and_presets.sql:81`; `WorkspaceSidebar.tsx:37` requires dispatch. No later preset migration found. | Idempotent seed/preset update and first-run flow expose the intended module without manual DB changes. Actual deployed preset data still needs validation. |
| UX-03 / P1 | Mobile hides sidebar while substitute menu contains only projects/pages/programs; core modules vanish. | `WorkspaceSidebar.tsx:102`; `components/layout/Navbar.tsx:45`, `:99`, `:106`. | One permitted route model rendered on desktop/mobile; empty projects must not remove module navigation. |
| UX-04 / P1 | CMR archive/operator/signature state is origin-global IndexedDB, unrelated to authenticated company. Account switching shares documents; business history is not synced to another device. | `apps/cmr/src/components/cmr/CmrWorkspace.tsx:122`, `:139`, `:295`, `:308`; launcher claim `apps/workspaces/src/app/page.tsx:32`. | Clearly scoped guest mode, tenant-bound persisted business archive, unique atomic numbering and company/load linkage. Confirm A→B switch, new browser and concurrent generation. |
| UX-05 / P1 | Marketplace/CMR shared account links point at missing local /auth, /profile, /billing, /settings routes. | `packages/ui/src/Navbar.tsx:67`, `:267`, `:275`, `:283`; app navbar callers provide no destinations. | Configure crossAppUrl and return-to. Booking already has correct pattern in marketplace board `:457`. |
| UX-06 / P1 | Dashboard Approve/Retry/Resolve/Recalculate open descriptive drawers without carrying out the action. | `apps/workspaces/src/app/(workspace)/dashboard/page.tsx:93`, `:127`, `:142`; `InspectorDrawer.tsx:37`. | Real mutation and correct entity ID, pending/error/success feedback, audit trail. |
| UX-07 / P1 | Credit-risk UI does not consume server risk API; overdue is never passed and local thresholds disagree. | `apps/workspaces/src/lib/api/crm.api.ts:111` has no frontend callers; `CreditRiskSemaphore.tsx:29`, `:48`; `app/records/page.tsx:16`. | One server policy reflected in list and both assignment entry points, with fresh status/reasons. Keep existing server 403 as enforcement; do not introduce parallel rules. |

## Important functional and UX gaps

| ID / priority | Concern | Evidence / next check |
| --- | --- | --- |
| UX-08 / P2 | CRM 403/500 becomes No clients yet; import parse/API failures have no visible recovery. | `app/records/page.tsx:26`, `:89`; `ImportClientsModal.tsx:73`, `:102`. Handle permissions, offline, corrupt files and failed imports distinctly. |
| UX-09 / P2 | My Active Bids only includes IDs booked during this mounted session; refresh clears it. | `apps/marketplace/src/app/board/page.tsx:392`, `:427`, `:481`. Use persisted ownership/booking relation and correct business terminology. |
| UX-10 / P2 | Live legacy Excel page still exposes no-op Save as Template and Generate Excel; Save & Close only closes. | `apps/workspaces/src/app/workspaces/page.tsx:66`; `ExcelAutomationTool.tsx:352`, `:355`, `:381`. Consolidate onto supported Mini Program flow or implement complete export/persist. |
| UX-11 / P2 | Notification preference toggles, language and change-password controls are unwired. Tenant color values saved but not used by frontend styles. | `apps/workspaces/src/app/settings/page.tsx:87`, `:94`, `:107`, `:119`; `WorkspaceSettings.tsx:62`. Persist and apply, or remove unsupported controls. |
| UX-12 / P2 | ETA example 14:00 CET is passed into Date(...).toISOString and is invalid. | `StopSequenceEditor.tsx:388`; `app/(routes)/dispatch/page.tsx:189`. Typed date/time with explicit zone; invalid input gets field feedback. |
| UX-13 / P2 | Keyboard-only users cannot activate CRM rows; modal focus/dialog semantics missing; Inspector width exceeds narrow mobile viewport. | `app/records/page.tsx:125`; `LoadAssignmentModal.tsx:115`; `InspectorDrawer.tsx:45`; shared dropdown hover only `Navbar.tsx:159`. Runtime accessibility/visual QA remains required. |
| UX-14 / P2 | Dashboard sets 100% when no runs exist and fabricates flat trends; Dashboard/Metrics duplicate route, future modules bypass module filtering. | `app/(workspace)/dashboard/page.tsx:70`, `:82`; `WorkspaceSidebar.tsx:39`, `:60`, `:61`. Unknown/no data must be explicit; single canonical navigation. |
| UX-15 / P2 | Default CRM Current situation block fetches email data but ignores it and always renders No emails synced yet after loading. | `apps/workspaces/src/components/projectPage/ClientCurrentSituationBlock.tsx:16`, `:23`; default client layout `app/records/[clientId]/page.tsx:65`. Render real messages/summary and error/empty distinctly. |

## Product architecture gaps

- Company presets are transport vertical/module bundles, not user work environments. `workspaces.repository.ts:67` returns their union and `WorkspaceSidebar.tsx:54` uses the same set for every user. Dispatcher/Logist/Delivery home/navigation and task priorities do not exist as a persona layer.
- Basic account roles carrier/shipper/admin (`packages/types/src/index.ts:9`) and custom role title (`team/page.tsx:195`) are distinct from backend capabilities. A Dispatcher text label does not create a permission set. Backend capability implementation must be audited independently; do not infer it is absent from this UI finding.
- Delivery as last-mile is a working assumption pending business definition. Public POD camera/upload exists, but is not a complete Delivery or driver workspace. Routes optimization remains a placeholder (`apps/workspaces/src/app/routes/page.tsx:9`), as does Workspaces Marketplace Intelligence (`app/marketplace/page.tsx:9`). Marketplace app freight board itself is implemented.
- Multiple legacy and current surfaces coexist: /workspaces tabs vs. /dashboard, /fleet, /programs; generic records/collections vs. CRM /records; Marketplace Intelligence placeholder vs. cross-app freight board. Consolidation must preserve persisted data and canonical URLs instead of building another disconnected surface.
- Driver payroll/settlements UI at `apps/workspaces/src/app/(workspace)/billing/settlements/page.tsx:3` is an Active Development marketing placeholder. Billing subscription status, shipment settlement records and invoice/EDI widgets are separate implemented surfaces; their presence does not prove a complete driver settlement workflow.
- Customer View is a localStorage presentation setting (`useCustomerView.ts:8`), not a server authorization boundary. Any future customer portal requires server-side scope/access enforcement; never rely on hidden components.

## Retired or stale claims from July mapping

The prior CONCERNS.md was replaced because it described CRM as missing and proposed adopting an ORM. Current project explicitly requires SQL migrations and no ORM. The current tree contains `apps/api/src/domains/crm`, `useCrm.ts`, client detail pages, ImportClientsModal, client/project links and email/risk APIs. These are implementation surfaces, not proof integrations and release acceptance are complete. Do not recreate these from scratch based on old mapping.

Legacy statements about missing integration migrations, encryption tests, KPI evaluator tests and Outlook pagination require re-verification in backend/ops audit; they are not carried forward as confirmed merely because an old document said so. Missing docs or unverified UAT are distinct from missing source code.

## Verification gaps and release gates

Root audit additions (2026-10-08): public connector signature-presence check and company-UUID hardware ingress are P0. Tenant admin workspace read bypass, stale HTTP token authority, overdue/award guard divergence, waterfall/load atomicity, LTL duplicate outbox, invoice state/balance and deployment durability are covered in `../audits/2026-10-08-BACKEND.md` and `../audits/2026-10-08-INTEGRATIONS-OPS.md`. Current validation: API741 pass/1skip, Workspaces161pass, extra CMR/Marketplace6pass, Python45pass, all builds/typechecks pass; npm audit32 entries. These green results do not negate source-confirmed gaps. Central priorities and gate ownership: `../audits/2026-10-08-PRODUCTION-READINESS.md` and `../ROADMAP.md`.

- This audit did not run a live UI, actual DB fixtures, real provider calls, visual QA or all user journeys. No production readiness percentage is justified from static inspection.
- Before pilot: assignment persist/403 boundary, tenant isolation including CMR browser storage, cross-app sign-in/return/logout, fresh tenant navigation and working dashboard actions.
- Before broad production: persona usability tasks, supported Delivery scope, error recovery, retry/idempotency, real sandbox connectors, locale/time-zone consistency, 390/768/1440 px light/dark and keyboard/screen-reader checks.
- `LoadMarker.tsx:416` contains a legacy mockVehicle, but LiveTrackingMap currently uses VehicleMarker directly; do not label this an active fake telemetry incident without tracing a caller.
- Prioritize task-level E2E and service invariants over adding more tests mirroring isolated components. Existing backend and frontend tests do not prove a correctly connected user path (UX-01 is the concrete example).
