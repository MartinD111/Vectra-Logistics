# Milestones

## v7.0 Mini Program v3 & Connector Lifecycle (Shipped: 2026-08-12)

**Phases completed:** 8 phases, 56 plans, 104 tasks

**Key accomplishments:**

- Wired the `actions` domain onto the main HTTP router — thin controller delegates, capability-gated routes, and mounting — then had the operator confirm the whole phase works end-to-end against a live API and database (D-04).
- Additive `durableAction` field on `PluginBlockManifest` with closed-vocabulary validation restricted to the 2 real (non-501) action handlers, a mirrored `actions.api.ts` frontend client for `POST /api/v1/actions/invoke`, and an automated text-parsing drift test enforcing frontend/backend allow-list lockstep.
- Extended `DynamicBlockView.tsx`'s `runAction()` to call the real `POST /api/v1/actions/invoke` endpoint strictly after the sandbox call returns, using one fresh per-click UUID reused across both idempotency-key fields, and shipped a working "Run Workflow" builtin plugin proving the whole chain end-to-end.
- Operator accepted Phase 36 as code-complete (Waves 1 & 2 shipped and green); the live, human-verified end-to-end proof (real `workflow_runs` row, double-click idempotency, failure-path inline error) is recorded as deferred human-UAT rather than executed during this run.
- Human operator confirmed all 8 live verification steps of the AI-plugin-authoring flow (generate, preview, save, grant, and duplicate-id collision auto-suffix) against a real running API + Postgres + workspaces frontend, closing out Phase 38 with live evidence for all three success criteria
- Live end-to-end verification of the marketplace publish/review/install-from-catalog flow — user confirmed all 11 checkpoint steps pass against a running stack
- Operator-confirmed live walkthrough of the full connector lifecycle (connect/disable/enable/test/scheduled-health-check/re-auth/disconnect/action-invoke) against the real running stack, closing out CONN-01 through CONN-06.

---

## v6.0 Unified Workspace Hierarchy (Shipped: 2026-07-20)

**Phases completed:** 4 phases, 21 plans, 35 tasks
**Timeline:** 2026-07-16 → 2026-07-20 (4 days) · 233 files changed, +14009/-174 lines

**Key accomplishments:**

- Tenant-safe, cycle-safe folder/project/program/collection schema with a materialized ancestor-index (`ancestor_ids`), a `folders_prevent_cycle_and_depth` DB trigger, composite `(id, company_id)` FKs on every parent-pointer relationship, and full migration from the pre-v5 `(companyId, actorId, body)` pattern to `RequestContext` + capability assertions + `event_outbox` (Phase 31)
- One aggregated `GET /folders/tree/full` endpoint reading the whole workspace tree (folders + projects + programs + collections + pages) in 5 parallel flat queries, plus lock-safe (`FOR UPDATE`, no lost updates) reorder and move/reparent endpoints gated by `workspace.admin` (Phase 32)
- Replaced the flat, hardcoded sidebar `ITEMS` list with a real expand/collapse tree — per-user persisted expand state, module-aware visibility recursively evaluated at every depth, and breadcrumbs derived from the live tree ancestor path on every detail page (Phase 33)
- Full organize flow shipped end-to-end: create + inline rename via the codebase's first context-menu component, drag-to-reorder/reparent via `@dnd-kit` with exact-server-text illegal-drop rejection, and archive with a descendant-count confirmation dialog plus zero-descendant Undo (Phase 34)
- Milestone audit caught and fixed inline (not deferred): a critical folder-move bug flagged by Phase 31's own code review but left unresolved through phase sign-off — non-atomic move (folder's own row and descendants' `ancestor_ids` committed as two separate transactions) and unvalidated descendant depth (a move could silently push a descendant past the depth-3 invariant). Confirmed live and reachable through the Phase 34 drag-to-reparent UI by the integration checker; fixed with a single shared transaction + pre-move depth validation, plus 3 new regression tests

**Known deferred items at close:** Tech debt only, no functional gaps — see `.planning/milestones/v6.0-MILESTONE-AUDIT.md`. Phase 33: expand/collapse state briefly reads the wrong localStorage bucket on fresh page load before SSO resolves (self-corrects on next toggle). Phase 34: 5 warning + 5 info-level code-review findings remain open (context-menu mutual-exclusion, drag-error timer cleanup, no client-side folder-into-descendant guard, silent no-op on folder-to-root drag, minor typing/DX items) — none are data-integrity issues, the backend correctly rejects illegal moves regardless. Also outstanding: 3 consolidated human-UAT checklists from Phase 34's deferred checkpoints (context-menu/create/rename, archive+undo, drag-to-reorder/reparent) have not yet been walked through manually.

---

## v5.0 Platform Foundation & Durable Execution (Shipped: 2026-07-15)

**Phases completed:** 4 phases, 8 plans

**Key accomplishments:**

- Hardened `docs/architecture/current-state-truth-matrix.md` into the single audit-grade Phase 27 artifact, covering grouped repository inventory, strict imported-roadmap reconciliation, a real command baseline, and the ADR gaps that block architecture-changing v5 work.
- Added one typed `RequestContext`, one capability surface, focused tenant/trust regression tests, and a Phase 28 security contract for future actions.
- Versioned event_outbox envelope with a records collection-created transaction pilot
- Database-anchored outbox dispatcher with bounded retry and a workflow-ready records event catalog
- Persisted workflow drafts and manual notification runs with tenant-scoped logs, idempotency, and real automation UI state

**Known deferred items at close:** 6 inherited v4 manual-UAT/verification items remain acknowledged in `.planning/STATE.md`; no missing v5 requirements.

---

## v4.0 Workspace Records & Views (Shipped: 2026-07-15)

**Phases completed:** 6 phases, 24 plans
**Timeline:** 2026-07-13 -> 2026-07-15

**Key accomplishments:**

- Completed the generic page/record body palette: checklist, toggle, quote, code, media, simple table, columns, sub-page, and inline mentions.
- Added the Records+Views data model and API domain: company-scoped collections, records, views, parent records, property schemas, and record bodies.
- Added record detail pages with schema-driven property editing and the existing page editor as the body editor.
- Replaced legacy page Kanban with a real `collection-view` board and zero-data-loss migration path.
- Added view UX parity: filters, sorts, card preview properties, column aggregations, view switching, and table view.
- Added list, calendar, gallery, and timeline renderers over the same `collection_records` source.

**Known deferred items at close:** Tech debt/manual UAT only, no missing v4 requirements - see `.planning/milestones/v4.0-MILESTONE-AUDIT.md`. Phase 25/26 live-browser UAT remains pending; Phase 26 has warning-level UI follow-ups around timeline geometry/copy, settings stale-config race, calendar duplicate-create guard, and gallery cover URL expectations.

## v3.0 On-Premise GA (Shipped: 2026-07-13)

**Phases completed:** 7 phases, 16 plans, 31 tasks
**Timeline:** 2026-07-12 → 2026-07-13 (2 days) · 147 commits, 119 files changed, +13689/-343 lines

**Key accomplishments:**

- Boot-time fail-fast validation for `ENCRYPTION_KEY`/`JWT_SECRET` (no production fallback) and permanent removal of the `admin@admin.com` seed user from any customer-facing install path (Phase 14)
- A `schema_migrations`-tracked, idempotent `npm run migrate` runner used identically by both first-run and upgrade — replacing manual per-file `psql` — plus a `docker-compose.prod.yml` assembling all four production images with `DEPLOYMENT_MODE=cloud|on-prem` gating seed data and registration (Phases 15-16)
- A one-shot, re-run-safe installer (`install.ts`) that generates secrets, creates the first company + real admin, runs migrations, writes `DEPLOYMENT_MODE=on-prem`, and optionally wires a local Gemma/Ollama endpoint — with backend-side dispatch so every AI feature (not just the browser path) works fully offline on an on-prem install (Phases 17-18)
- One authoritative `VERSION` file stamped into every image and reported by `/health`, a per-release `CHANGELOG.md`, and a documented 5-step upgrade procedure (Phase 19)
- CORS/Socket.IO restricted to an env-configured origin allowlist, rate limiting on `/api/auth/*`, and a `/health` endpoint that live-checks Postgres + Redis reachability instead of returning a static OK (Phase 20)
- Milestone audit caught and fixed inline (not deferred): a code-review-found critical bug where the auth rate limiter 500'd behind any reverse proxy without `trust proxy` configured, and a cross-phase integration gap where `docker-compose.prod.yml` never forwarded the new CORS/trust-proxy env vars into the API container — both closed, plus a "Fresh install" section added to `docs/DEPLOYMENT.md` since no shipped doc explained how to run the installer

**Known deferred items at close:** Tech debt only, no functional gaps — see `.planning/milestones/v3.0-MILESTONE-AUDIT.md`. Phase 20: no timeout on `/health`'s Postgres/Redis probes (a hung, not refused, connection could hang the endpoint); the auth rate limiter shares one bucket across all 5 endpoints (a locked-out attacker could also lock a legit user out of `/forgot-password`); CORS origin normalization/doc-comment/duplication cleanup. Phase 16: live `docker compose config` validation against real secrets remains a manual check, never automated. Also carrying forward v2.0's known deferred items (Phases 7-11 missing formal VERIFICATION.md, independently re-confirmed wired) — see STATE.md → Deferred Items.

---

## v2.0 Workspace Engine — Engine Unification (Shipped: 2026-07-12)

**Phases completed:** 7 phases, 8 plans, 10 tasks
**Timeline:** 2026-07-06 → 2026-07-12 (6 days) · 47 files changed, +4584/-1021 lines

**Key accomplishments:**

- Added a generic `WorkspaceBlockRegistry` + `WorkspaceBlockPlugin` contract (native code + manifest/sandboxed flavors) and an exhaustive `pageBlockRegistry` over all 30 `PageBlockKind`s, enforced at compile time
- Replaced `PageBlockView`'s 30-case switch with registry dispatch and `LivePageCanvas`'s edit-mode switch with `pageBlockRegistry.renderEditor` — both hand-maintained page switches eliminated with zero behavior change
- Replaced Mini Program's `BlockView` 15-case switch with `miniProgramBlockRegistry.render`, an instance of the same `WorkspaceBlockRegistry` class pages use — proving one genuinely shared engine, not parallel copies
- Extracted a shared `buildPaletteItems(registry)` helper so the page slash menu and mini-program add-menu both derive their palettes from registry data
- Proved the core extensibility promise end-to-end: added a native `callout` block via one plugin entry (3 files touched, zero dispatch edits) and a manifest `rowCountCallout` plugin via the declarative path (zero new vocabulary, zero dispatch edits)
- Closed out the milestone with `docs/ARCHITECTURE-WORKSPACE-ENGINE.md` (engine contract, native/manifest split, `keyOf` seam, package-promotion path) and confirmed the automations `WorkflowBuilder.tsx` remains untouched and explicitly parked as a deferred future migration target

**Known deferred items at close:** Milestone audit (`.planning/v2.0-MILESTONE-AUDIT.md`) found all 14/14 requirements satisfied and cross-phase wiring fully confirmed, but flagged tech debt: Phases 7-11 are missing formal `VERIFICATION.md` (never run after execution, though independently re-confirmed wired by the audit's integration check), and REQUIREMENTS.md checkboxes are stale for 8 of 14 requirements as a result. No functional gaps — backfill via `/gsd:validate-phase` per phase if desired. Also carrying forward v1.0's 4 pre-existing deferred items (7 human-UAT scenarios + 2 verification sign-offs, Phase 02/03) — see STATE.md → Deferred Items.

---

## v1.0 CRM Rework (Shipped: 2026-07-06)

**Phases completed:** 6 phases, 15 plans, 33 tasks

**Key accomplishments:**

- "Linked Projects" section on the client detail page: searchable attach picker, collapsed per-project cards with an override-count badge, and three independently toggleable rate/employee/notes override editors following the D-04 grey-italic-vs-primary-accent visual contract.
- Domain-based email-to-client matcher with free-mail denylist, composite-unique email_messages migration, and upsert repository — the building blocks syncEmails() (plan 02) will call
- syncEmails() Graph orchestration with pagination and domain-based client matching, wired into a 15-minute BullMQ repeatable job started at API bootstrap
- credit_risk KPI evaluator computing utilization + overdue-invoice risk per client, with kpi_rules.target_client_id and a real (non-stub) GET /crm/clients/:id/risk response
- Red frosted-glass warning in the load-assignment form, shown the instant an over-limit client is selected, plus a fix for a stale pre-Phase-1 hook import

**Known deferred items at close:** 4 (see STATE.md → Deferred Items) — 7 pending human-UAT scenarios (Phase 02/03) and 2 verification sign-offs, all manual checks on shipped CRM features.

---
