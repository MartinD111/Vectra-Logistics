# Phase 98: Persona Workspaces, Onboarding & Permissions - Research

**Researched:** 2026-10-08  
**Domain:** Multi-role tenant authorization, workspace onboarding, role-aware navigation, account verification and recovery  
**Confidence:** HIGH for current repository behavior; MEDIUM for deployment mail configuration and legacy-role mapping

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked decisions and phase constraints
- **D-01:** A member can switch among the operational views assigned to that member. A user cannot select an unassigned view.
- **D-02:** Save the member’s last selected view. On first entry, choose the view for the member’s primary assigned role (for example, dispatcher → Dispatch; driver → My Tasks).
- **D-03:** Keep the view switcher available in the main application header.
- **D-04:** If a saved view is no longer authorized, move the member to the first remaining allowed view and show a notice.
- **D-05:** Changing the active view never changes the member’s capabilities and does not create another workspace or copy of tenant data.
- **D-06:** Use the phase’s role set: owner, admin, dispatcher, logist, Delivery operator, driver, finance, and viewer. A member may hold multiple assigned roles and therefore may switch among their assigned views.
- **D-07:** The company’s type is separate from member role assignments. Company type and preset selection do not grant API capabilities.
- **D-08:** The capability matrix is enforced on the server. Hiding a module or navigation item is not authorization; direct URL and API attempts must receive the server’s denial.
- **D-09:** Preserve the explicit phase acceptance rules: a driver sees only that driver’s assigned tasks; finance can approve permitted invoices; a viewer cannot mutate data; the allowed key modules remain reachable on mobile.
- **D-10:** Owner/admin selects a member’s primary role when assigning roles. The primary role must be assigned; if it is later revoked, a deterministic remaining role/view is selected.
- **D-11:** For Phase 98 planning, use this temporary owner/admin boundary: owner handles ownership and finance; admin handles members and operations. Keep it explicitly temporary, not an immutable business policy.
- **D-12:** Existing `carrier`/`shipper` values remain unresolved legacy roles. Do not map them automatically or grant new privileges until a mapping is explicitly confirmed.
- Reuse the existing workspace, preset, and collection model; do not create another workspace/database per view. Reuse shared API capability/authentication layers. Do not use an ORM; use new idempotent, sequential SQL migrations if needed. Reuse crossAppUrl. Preserve the dirty worktree and staged changes; do not reset, clean, or commit unrelated files.

The user directly confirmed D-01 through D-05 and D-10 through D-12. The owner/admin boundary is explicitly temporary for planning. Other role-capability implementation choices remain provisional where marked in CONTEXT.md.

### Claude’s Discretion (provisional; not user-confirmed)
- Only owner grants/transfers owner/admin privileges; owner/admin manage ordinary roles. Do not let admin assume or transfer ownership.
- Dispatcher, logist, and Delivery operator access tenant records in their operational areas; driver is restricted to assigned tasks. Combine capabilities of all assigned roles; active view only changes presentation.
- Owner and finance may approve eligible invoices; admin and operational roles may not. Invoice workflow remains in its later phase.
- Onboarding collects one primary company type and allows multiple presets; it recommends presets for confirmation, can be revisited by owner/admin, creates blank collections without demo records, and gives the owner/admin a next step. Members land on their primary role home; dispatchers land in Dispatch.
- Before email verification, expose only verification/resend and block operational data. Resend is self-service with neutral copy and rate limiting. Successful reset invalidates existing sessions and returns to sign-in. A provider failure must not be reported as a sent message and should give a neutral retry path.

### Deferred Ideas
None were recorded. Phase 98 still must not absorb the operational workflows assigned to phases 99–103.
</user_constraints>

<architectural_responsibility_map>
## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|---|---|---|---|
| Role assignment and current membership authority | API/Backend | Database/Storage | Team services and request context must resolve assigned roles on protected requests. |
| Capability evaluation and resource ownership | API/Backend | Database/Storage | Direct URL/API calls require server policy and tenant/resource scoping. |
| Selected view and primary-role persistence | Database/Storage | API/Backend; Browser/Client | Persist per user, validate against current roles, hydrate shell/header. |
| Company-type onboarding and workspace presets | API/Backend | Database/Storage; Browser/Client | Existing setup UI selects presets; workspace and collection setup are persisted. |
| Role-aware navigation and home routing | Browser/Client | API/Backend | Render permitted destinations, while keeping API authorization authoritative. |
| Verification/reset email | API/Backend | Database/Storage; external mail provider | Token consumption and session revocation are server-owned; delivery is external. |
</architectural_responsibility_map>

<research_summary>
## Summary

Phase 98 is primarily a permission and data-model change, not a UI-only persona selector. The repository stores one legacy users.role value (carrier, shipper, admin), derives RequestContext.roles from that value, and grants most named capabilities to any authenticated tenant member. The team API accepts only the legacy roles. Multi-role support therefore needs an explicit persisted role-assignment model, a canonical current-role resolver, a migration/compatibility strategy for old route guards, and negative API checks. Shared frontend UserRole, AuthUser, and RequireRole are single-role as well.

The workspace onboarding foundation is reusable: signup creates a workspace, setup already applies multiple generic presets, and a trigger seeds logistics collections for new companies. However, company type is not separately persisted, one-workspace-per-company is not database-unique, and setup currently ends at /dashboard for everyone. Desktop navigation uses enabled modules rather than capabilities; the sidebar is hidden below lg and the current mobile drawer receives project/folder navigation, not app modules. user_preferences and the existing preset API are likely integration points, subject to defining primary-role and active-view storage.

Verification/reset needs more than adding an email call. The auth controller stores raw UUID tokens but no general transactional mail sender appeared in inspected runtime configuration; Microsoft Graph send-mail is tied to an optional tenant-connected Outlook mailbox. Verification/reset select a token before beginning a transaction and then use shared-pool queries for updates/deletes, so token consumption is not one atomic, connection-scoped operation. requireVerified exists but is not used by inspected routes, login issues JWTs for unverified users, and reset has no visible session-revocation step. Phase 98 should reuse phase 94.1’s final session authority and add reset-specific revocation through that same mechanism.

**Primary recommendation:** Plan around one authoritative multi-role/capability resolver, reuse the tenant workspace/preset onboarding model, and treat mail delivery, one-time token consumption, and session revocation as one server-side lifecycle. Persist active view only as presentation state, validated against assignments and excluded from permission evaluation.
</research_summary>

<standard_stack>
## Standard Stack

No new library is indicated by current source. Keep the established stack:

| Area | Existing implementation | Research implication |
|---|---|---|
| API | Express, TypeScript, Zod DTOs, service/repository domains, pg | Use existing domains and keep permission decisions on the backend. |
| Database | PostgreSQL, parameterized SQL, numbered migration files | Idempotent sequential SQL only; inspect current migration inventory/ledger at execution time. No ORM. |
| Frontend | Next.js 14, React, shared @vectra/auth, @vectra/types, @vectra/ui | Extend shared contracts and existing shell/header/nav. |
| Server state | TanStack React Query and existing API hooks | Invalidate role/view queries after member or preference changes. |
| Email | No general transactional mail adapter found in inspected API config/services; Outlook Graph code is mailbox integration | Confirm deployment’s system mail provider before selecting an SDK. |
| Validation | API Node test runner and Workspaces native tests; no browser E2E runner in root scripts | Pair integration/component tests with manual mobile/email browser checks. |
</standard_stack>

<architecture_patterns>
## Architecture Patterns

### Target flow

Member → Workspaces shell and active-view selector → saved per-user view preference.

Member → API authentication → current membership and all assigned roles → capability policy → tenant/resource ownership checks → domain service/repository → PostgreSQL.

New tenant → company plus one workspace → separately persisted company type → owner/admin confirms existing presets → empty collections → home chosen by primary role.

Signup/resend/reset → expiring token → configured transactional provider → atomic token consume plus verification/password/session update → sign-in.

### Source findings and planning consequences

| Concern | Evidence in current code | Planning consequence |
|---|---|---|
| Authentication roles | RequestUser has one role; buildRequestContext returns [user.role] (apps/api/src/core/auth/request-context.ts:6-30,48-58). HTTP middleware rereads current users row (apps/api/src/core/auth/middleware.ts:30-57), but requireRole compares only the scalar role (:60-71). | Resolve all assignments in the authoritative request context; replace scalar-role authorization. Reuse phase 94.1’s final HTTP/socket authority, which is an upstream dependency. |
| Capabilities | CapabilityName is coarse; only workspace.admin/integration.admin check admin, while page, record, program, workflow, module, and action capabilities allow any authenticated tenant member (apps/api/src/core/capabilities/index.ts:9-20,40-88). requireCapability/assertCapability already provide enforcement seams (:150-173). | Extend the central policy and add resource-level ownership checks where driver assignment matters. Hidden navigation cannot satisfy ROLE-02/SAFE-01. |
| Role assignment | Signup/team DTOs accept carrier, shipper, admin (apps/api/src/controllers/authController.ts:14-28; apps/api/src/domains/team/dto/member.dto.ts:3-17). Team add/update stores one role and team management checks only admin (team.service.ts:20-68,167-169). Shared UserRole/AuthUser and frontend RequireRole are scalar (packages/types/src/index.ts:9-29; packages/auth/src/guards.tsx:30-55). | Audit all scalar role consumers before changing role storage. Existing route gates include fleet, LTL, yard, billing waive, AI/integrations and KPI/company handlers. |
| Company type vs role | database/init.sql:5,27-43 defines the legacy enum and one role column. The auth form sends one carrier/shipper role (apps/workspaces/src/app/auth/page.tsx:49-53,88-96); signup creates a workspace, ignores company_type and assigns the creator admin (authController.ts:61-106). Shared Company type has no company-type field (packages/types/src/index.ts:45-60). | Define independent company-type persistence and a data migration. Do not equate company type, preset, and permission. |
| Workspace/presets | workspaces.company_id is indexed but not unique (database/migrations/003_workspaces_and_presets.sql:16-31). workspace_applied_presets permits multiple presets (:51-57). Repository unions enabled modules (workspaces.repository.ts:9-12,52-68); service allows shared seeds or the tenant’s own presets (workspaces.service.ts:104-134). | Reuse existing APIs and tenant validation. Signup creates one workspace in its transaction (authController.ts:76-89), but the one-workspace convention is not database-enforced; make setup retry-safe. |
| Collections | Migration 073 seeds Shipments, Carriers, Drivers, Loads, Stops on company insertion (database/migrations/073_ltl_collection_bridge.sql:64-177) and updates existing collection schemas (:7-62). | Reconcile onboarding with trigger behavior; prove expected collections are empty of demo records. |
| Per-user view | user_preferences has one row per user and notification/language/theme values (database/init.sql:180-190); profileController reads/updates those fields (apps/api/src/controllers/profileController.ts:100-139). | Existing preference seam may hold active view; add an explicit validated API/schema contract for primary role and selected view. |
| Navigation/mobile | WorkspaceSidebar filters by enabled modules and uses crossAppUrl for CMR (apps/workspaces/src/components/layout/WorkspaceSidebar.tsx:20-44,50-80); it is hidden below lg (:99-121). Navbar’s rightSlot is New Project and mobileNavigation is currently project/folder navigation (Navbar.tsx:25-28,104-106; packages/ui/src/Navbar.tsx:45-56,342-380). | Extend the existing shell/header/mobile drawer. Apply the same capability result across desktop and mobile. |
| Setup/landing | /setup supports multi-preset selection and finishes at /dashboard (apps/workspaces/src/app/setup/page.tsx:15-43,45-53,101-140); auth defaults to /dashboard (auth/page.tsx:56-66). | Reuse setup, then route by primary role. Only dispatcher→Dispatch and driver→My Tasks are confirmed examples. |
| Verification/reset | Signup stores a 24-hour token and leaves email send as a stub (authController.ts:116-145). Forgot-password has neutral text and stores a 30-minute token but does not send (:252-282). Verify/reset select before BEGIN, then update/delete through pool queries (:215-249,285-325). Token table has raw unique token and expiry (database/init.sql:160-168). Auth routes rate-limit the five auth endpoints to 20 per 15 minutes (authRoutes.ts:8-29). requireVerified is defined but has no route use; login signs even unverified users (middleware.ts:74-84; authController.ts:158-207). | Use one checked-out transaction connection for atomic one-time consumption/state updates. Keep neutral enumeration behavior and rate limiting. Reuse 94.1 session revocation rather than adding a competing mechanism. |
| Mail sender | No SMTP/SendGrid/Resend/Mailgun/system sender appeared in inspected API config/services. Outlook’s fresh token may be unavailable in demo/disconnected mode (outlook.service.ts:146-152); campaign sends use Graph for a connected mailbox (campaigns.service.ts:58-60). | Confirm deployment’s configured transactional provider. Do not depend on optional tenant Outlook connectivity for auth mail. |
| Driver identity | Initial drivers table contains contact/license data but no user_id (database/init.sql:192-204). Loads use driver_id as a resource ID. | Driver-only task filtering needs a verified user↔driver binding; do not match by name/email without a binding contract. |

### Existing component ownership

- Authorization: apps/api/src/core/auth/, apps/api/src/core/capabilities/, apps/api/src/domains/team/.
- Member state: existing team/profile preference API and repository.
- Tenant setup: existing /setup, workspace APIs, presets, trigger-seeded collections.
- Frontend: packages/types, packages/auth, apps/workspaces shell/Navbar/WorkspaceSidebar and API hooks.
- Auth lifecycle: authController/authRoutes plus a resolved provider abstraction and phase94.1 session invalidation.
</architecture_patterns>

<dont_hand_roll>
## Don’t Hand-Roll

| Problem | Avoid | Reuse | Why |
|---|---|---|---|
| Permission decision | Per-page role conditionals or UI-only policy | capabilityService, requireCapability, domain ownership checks | API authorization is authoritative; a view cannot authorize a request. |
| Persona data | Workspace/database per view | Existing tenant workspace and applied presets | Preserve one shared tenant data set. |
| Navigation | Second sidebar/shell | WorkspaceSidebar, AppShell, Navbar slots/mobile drawer, crossAppUrl | Existing navigation entry points support capability filtering. |
| Auth email | Optional tenant Outlook mailbox or raw SMTP calls embedded in controllers | Configured transactional sender abstraction, after confirming it exists | Tenant mailbox can be disconnected and is not a reliable platform sender. |
| One-time consumption | SELECT then unrelated update/delete queries | Atomic consume and user/session update on one transaction client | Concurrent replay must have exactly one winner and rollback must preserve state. |
| Session revocation | Frontend logout or second blacklist system | Final phase94.1 authoritative revocation/version mechanism | Existing bearer tokens and sockets must lose rights too. |
</dont_hand_roll>

<common_pitfalls>
## Common Pitfalls

1. **Scalar-role fallback:** Multi-role UI can coexist with scalar-only API/frontend guards. Audit every requireRole/user.role reader and test the authoritative resolver.
2. **Legacy role conflation:** carrier/shipper currently mix company category and endpoint authorization. Do not map labels to logist/dispatcher/Delivery without validating real data semantics.
3. **View/preset as permission:** A forged view or enabled module must not grant access; validate saved views against assignments and reauthorize each API request.
4. **Owner/admin ambiguity:** Signup calls the creator an owner but stores admin; no separate ownership relation is visible in the initial schema. Bootstrap and migration semantics are unresolved and the proposed restrictions are provisional.
5. **Duplicate or fake onboarding:** Workspace-per-company is not unique in SQL, setup always returns to Dashboard, and collection seeding is separate. Make retry behavior safe and do not seed demo business records.
6. **False email success/replay:** Current email send stubs and non-atomic token queries can claim delivery without a message and allow races. Preserve neutral public responses, verify provider acceptance, atomically consume, and revoke old sessions.
7. **Mobile navigation gap:** Sidebar is hidden below lg and mobile drawer currently shows projects/folders, not the key app modules. Verify actual route reachability at phone width.
</common_pitfalls>

<validation_architecture>
## Validation Architecture (Nyquist planning inputs)

These are required observable checks for plan mapping; they are not test results. Each task should reference its narrowest check. No tests were run for this research.

| Slice | Observable check | Evidence type |
|---|---|---|
| Role persistence/migration | Legacy users keep intended effective assignments; multiple roles plus one primary role round-trip; unassigned role/view cannot be saved; migration safely reapplies. | Disposable PostgreSQL migration and service/repository tests; inspect migration ledger at execution. |
| Capability matrix | Approved role/capability pairs pass/fail correctly via direct API routes; company type and active view do not change rights. | Capability matrix unit tests plus API integration tests. Include multiple roles and two tenants. |
| Tenant/resource scope | Cross-tenant access and viewer mutation are denied; driver cannot change IDs to access another driver’s task. | Real PostgreSQL/API integration. Resolve user↔driver binding first. |
| Session changes | Pre-change HTTP token and socket lose authority after role/member change and password reset under final 94.1 mechanism. | Reuse phase94.1 membership/socket integration harness. |
| Active view | Primary-role default, assigned-view switching, persistence after reload, deterministic revoked-view fallback plus visible notice; identical permissions in each view. | Preference API/service tests, Workspaces component tests, manual header/toast browser check. |
| Onboarding | Fresh tenant has one workspace, separate company type, selected preset/module union, blank intended collections, and primary-role home; retry creates no duplicate. | PostgreSQL signup/setup integration and UI happy path. |
| Mobile | Dispatch, CRM, Fleet, Documents reachable at narrow width only for entitled roles. | Workspaces component/build plus manual browser UAT; no browser E2E runner was found in root scripts. |
| Email | Known/unknown account responses remain neutral; provider gets correct link; provider failure does not claim sent; resend is rate limited. Verify delivered link in provider sandbox if credentials exist. | Injected provider fake for contract/error cases, route tests for response/rate behavior, separate sandbox delivery evidence. |
| Token/reset race | Concurrent consume has exactly one success; expired/replayed token fails; password, token, and session changes commit atomically; old token/socket is rejected. | Two-connection PostgreSQL integration and HTTP/socket session test. |
| Regression/build | API and Workspaces compile; existing auth, capability, team, workspace suites remain green. | npm run build:api, npm run build:workspaces, targeted npm test -- <filter>, npm run test:web -- <filter>. |

**Limits:** Provider mocks prove payload/error behavior, not delivery. Without configured sandbox credentials, do not claim live provider acceptance. Build/component checks do not prove the mobile route is visibly usable; perform browser UAT. Complete phase94.1 before phase98 execution and reuse its final session authority.
</validation_architecture>

<open_questions>
## Open Questions

1. What is the canonical company-type taxonomy and persistence field? Signup ignores company_type; generic presets are workspace configuration data.
2. What separate mapping, if any, should be approved for legacy `carrier`/`shipper` values? For Phase 98 they remain unresolved, are not auto-mapped, and receive no new privileges; inspect production data before a later mapping.
3. Which owner/admin may assign ordinary roles, and who may grant owner/admin? The temporary owner/admin boundary is selected for planning, while exact role-grant authority remains provisional.
4. What is the trusted user↔driver binding? The checked-in drivers schema has no user_id, so driver-specific task scoping cannot yet be proven.
5. What are the exact capability rows and home routes for every role? Only dispatcher and driver home examples are confirmed; finance’s actual invoice action is later-phase work.
6. Which transactional email provider is configured in deployment? No general provider adapter surfaced in inspected code.
7. Should team member creation send an invite/verification link or retain admin-set passwords? AddMember currently requires an initial password and its DTO comment says email infrastructure is absent.
8. How can a provider failure be communicated neutrally without revealing account existence?
9. What stable ordering should define “first remaining allowed view” if the member has multiple remaining views? The current plan uses oldest remaining assignment, then stable role key; this is an implementation default, not a separate user confirmation.
</open_questions>

<sources>
## Sources

### Primary: checked-in source
- .planning/phases/98-persona-workspaces-onboarding-permissions/98-CONTEXT.md; .planning/ROADMAP.md § Phase 98; .planning/PRODUCTION-REQUIREMENTS.md § ROLE-01..04 and SAFE-01.
- database/init.sql:5,27-43,160-204 — legacy role enum/user, auth tokens, preferences, drivers.
- apps/api/src/core/auth/request-context.ts:6-30,48-58; apps/api/src/core/auth/middleware.ts:21-84; apps/api/src/core/capabilities/index.ts:9-20,40-88,150-173 — identity and enforcement.
- apps/api/src/domains/team/dto/member.dto.ts:3-22; apps/api/src/domains/team/team.service.ts:20-68,167-169 — member role contract and team permissions.
- apps/api/src/controllers/authController.ts:14-28,61-145,158-207,215-325; apps/api/src/routes/authRoutes.ts:8-29 — signup, verification/reset, login, rate limit.
- database/migrations/003_workspaces_and_presets.sql:16-57,78-97; apps/api/src/domains/workspaces/workspaces.repository.ts:9-12,18-25,44-68,70-81,109-121; workspaces.service.ts:104-154 — workspace/preset model.
- database/migrations/073_ltl_collection_bridge.sql:7-62,64-177 — collection updates and trigger seeding.
- apps/workspaces/src/app/setup/page.tsx:15-43,45-53,101-140; apps/workspaces/src/app/auth/page.tsx:49-66,88-100; packages/types/src/index.ts:9-29,45-60; packages/auth/src/guards.tsx:30-55 — setup, redirect, types, frontend role guard.
- apps/workspaces/src/components/layout/WorkspaceSidebar.tsx:20-44,50-80,99-121; apps/workspaces/src/components/layout/Navbar.tsx:25-28,104-106; packages/ui/src/Navbar.tsx:45-56,342-380 — desktop/mobile navigation and header slots.
- database/init.sql:180-190; apps/api/src/controllers/profileController.ts:100-139 — user-preference seam.
- apps/api/src/domains/outlook/outlook.service.ts:146-152; apps/api/src/domains/campaigns/campaigns.service.ts:58-60 — optional tenant mailbox behavior.
- package.json:16-24; apps/api/package.json:8-11 — build/test scripts.

### Secondary
No external sources used. Deployment provider configuration was not independently inspected.
</sources>

<metadata>
## Metadata

**Research scope:** Role/capability architecture; legacy-role compatibility; workspace/company onboarding and presets; mobile/header navigation; verification/reset delivery and session revocation; validation seams.  
**Out of scope:** Implementing changes, deciding provisional role policies, later operational workflows in phases 99–103, or live provider testing.

**Confidence breakdown:** Current checked-in behavior: HIGH. Production DB shape: MEDIUM (live DB/ledger not queried). Legacy-role mapping and driver identity binding: LOW (not defined in source). Provider choice/live delivery: LOW/MEDIUM (no system sender found in inspected code; deployment settings unavailable). Test/build seams: HIGH; browser and live provider behavior unverified.

**Research date:** 2026-10-08  
**Valid until:** Reconfirm against source and deployment mail configuration before implementation; authorization/session code is actively changing in dependency phase 94.1.
</metadata>

---

*Phase: 98-persona-workspaces-onboarding-permissions*  
*Research completed: 2026-10-08*  
*Ready for planning: yes, with open decisions explicitly surfaced above.*
