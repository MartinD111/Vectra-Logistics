# Phase 98: Persona Workspaces, Onboarding & Permissions - Context

**Gathered:** 2026-10-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 98 gives one tenant workspace distinct operating views for dispatcher, logistics, Delivery operator, driver, finance, viewer, admin, and owner. It separates company type from the roles assigned to each member, persists each member’s active view, creates a server-enforced capability matrix, configures appropriate presets and navigation for new tenants, and completes real email verification and password-reset delivery through the configured provider.

The phase preserves one shared tenant/workspace and its data. Selecting a view does not grant permissions. API capabilities must enforce the same boundaries as the UI, including direct URL/API requests. This phase defines and gates role-sensitive actions; it does not replace the later operational delivery, logistics, document, and finance work in phases 99–103. Phase 98 depends on phase 94.1 for the tenant and session authority baseline and must reuse that authority rather than adding a competing enforcement path.
</domain>

<decisions>
## Implementation Decisions

### Active persona
- **D-01:** A member can switch among the operational views assigned to that member. A user cannot select an unassigned view.
- **D-02:** Save the member’s last selected view. On first entry, choose the view for the member’s primary assigned role (for example, dispatcher → Dispatch; driver → My Tasks).
- **D-03:** Keep the view switcher available in the main application header.
- **D-04:** If a saved view is no longer authorized, move the member to the first remaining allowed view and show a notice.
- **D-05:** Changing the active view never changes the member’s capabilities and does not create another workspace or copy of tenant data.

### Role and capability boundaries
- **D-06:** Use the phase’s role set: owner, admin, dispatcher, logist, Delivery operator, driver, finance, and viewer. A member may hold multiple assigned roles and therefore may switch among their assigned views.
- **D-07:** The company’s type is separate from member role assignments. Company type and preset selection do not grant API capabilities.
- **D-08:** The capability matrix is enforced on the server. Hiding a module or navigation item is not authorization; direct URL and API attempts must receive the server’s denial.
- **D-09:** Preserve the explicit phase acceptance rules: a driver sees only that driver’s assigned tasks; finance can approve permitted invoices; a viewer cannot mutate data; the allowed key modules remain reachable on mobile.
- **D-10:** Owner/admin selects a member’s primary role when assigning roles. The primary role must be one of the member’s assigned roles; if it is later revoked, the system selects a deterministic remaining role/view.
- **D-11:** For Phase 98 planning, use this temporary owner/admin boundary: owner handles ownership and finance; admin handles members and operations. Keep it explicitly temporary and do not treat it as a final, immutable business policy.
- **D-12:** Existing `carrier`/`shipper` values remain unresolved legacy roles. Do not map them automatically or grant them new privileges until a separate mapping is explicitly confirmed.

### Claude’s Discretion
The following remain provisional because no specific policy was supplied during the discussion. They can be changed before implementation:
- Owner and admin can manage ordinary member roles; only the owner can grant or transfer owner/admin privileges. Do not allow admin to assume or transfer ownership.
- Grant dispatcher, logist, and Delivery operator access to tenant records within their operational areas. Restrict drivers to their assigned tasks. For a member with multiple roles, combine the capabilities of the assigned roles; the active view filters the experience but does not reduce or increase the underlying capability set.
- Allow owner and finance to approve eligible invoices; admin and operational roles cannot approve them. The complete invoice workflow remains in its later phase.
- In onboarding, collect one primary company type and allow multiple operational presets. A short setup flow recommends presets for confirmation; an owner/admin can revise them later. Create appropriate empty collections without demo business records, and provide a clear next step. The owner/admin completes tenant setup; each member then lands on the home for their primary assigned role, with dispatchers landing in Dispatch.
- Until email is verified, allow only a verification/resend screen and block operational data. Offer self-service resend with neutral copy and rate limiting. After a successful password reset, invalidate old sessions and return the user to sign-in. If the provider fails, do not claim the email was sent; show a neutral retry path.

### Project constraints
- Reuse the existing workspace, preset, and collection model; do not create a second workspace or database for each persona.
- Use the existing shared API capability and authentication layers as the enforcement point. Keep later domain-specific policies in their owning phase.
- Do not use an ORM. If schema changes are needed, use new idempotent sequential SQL migrations.
- Reuse `crossAppUrl` and existing cross-app link patterns.
- Preserve the pre-existing dirty worktree and staged changes. Do not reset, clean, or commit unrelated files.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope, requirements, and continuity
- `.planning/ROADMAP.md` § Phase 98 — phase goal, dependencies, deliverables, and success criteria.
- `.planning/PRODUCTION-REQUIREMENTS.md` § Product and users and § Traceability — ROLE-01..04 and SAFE-01 requirements assigned to phase 98.
- `.planning/PROJECT.md` — product direction, one shared platform, and production-readiness constraints.
- `.planning/STATE.md` — current execution remains on phase 94.1; phase 98 is being planned ahead of that dependency.
- `.planning/GSD-CONTINUITY.md` — global phase namespace, dependency order, and preservation requirements for the dirty worktree.

### Audit evidence and prior safety decisions
- `.planning/audits/2026-10-08-PRODUCTION-READINESS.md` — production gaps and persona/authentication findings.
- `.planning/audits/2026-10-08-BACKEND.md` — backend role, capability, tenant, and session findings.
- `.planning/audits/2026-10-08-UI-UX.md` — current navigation, onboarding, and cross-app UX findings.
- `.planning/phases/94.1-production-safety-baseline/94.1-CONTEXT.md` — tenant/session authority baseline and boundaries phase 98 must reuse.

### Existing authorization, onboarding, and navigation code
- `apps/api/src/core/capabilities/index.ts` — current capability definitions and authorization service.
- `apps/api/src/core/auth/request-context.ts` — authenticated request context and role representation.
- `apps/api/src/core/auth/middleware.ts` — current membership lookup, role middleware, and verified-email guard.
- `apps/api/src/domains/team/team.service.ts` and `apps/api/src/domains/team/dto/member.dto.ts` — current member creation and role assignment contracts.
- `apps/api/src/domains/workspaces/workspaces.repository.ts` — tenant workspace and applied-preset behavior.
- `database/migrations/003_workspaces_and_presets.sql` — one-workspace-per-company model and support for multiple applied presets.
- `database/migrations/073_ltl_collection_bridge.sql` — logistics collection seeding for new companies.
- `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx` — module-driven navigation and existing `crossAppUrl` use.
- `apps/workspaces/src/lib/hooks/useTenantWorkspace.ts` and `apps/workspaces/src/lib/api/tenantWorkspace.api.ts` — preset queries and mutations.
- `apps/workspaces/src/context/AuthContext.tsx` — frontend session and user context.

### Verification and password-reset code
- `apps/api/src/controllers/authController.ts` — signup, verification, forgot-password, and reset-password handlers; current email send points are stubs.
- `apps/api/src/routes/authRoutes.ts` — legacy authentication route registration and rate-limit middleware.
- `apps/workspaces/src/app/auth/page.tsx` — current signup, sign-in, and forgot-password UI.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `WorkspaceSidebar` already builds navigation from enabled module keys and uses `crossAppUrl` for CMR. Extend the Workspaces shell and its mobile navigation instead of creating a second navigation system.
- `useTenantWorkspace` and `tenantWorkspace.api.ts` already fetch and update presets. `workspace_applied_presets` supports multiple presets whose modules are combined.
- `AuthContext` and `RequestContext` provide the existing frontend and backend session contexts.
- The team domain already creates members, changes roles, and records team events; it is the natural integration point for role assignment.

### Established Patterns
- The API uses Express domain routes, middleware, services, repositories, Zod DTOs, and PostgreSQL migrations. Database columns use snake_case; migrations are idempotent and sequentially numbered.
- `RequestContext.roles` is an array, but `buildRequestContext` currently derives it from the single `users.role` value. `capabilityService` currently limits workspace/integration administration to admins while granting most other capabilities to any authenticated tenant member. This is not yet the phase 98 role matrix.
- `authenticateToken` reads current membership from the database. Phase 94.1 is establishing current tenant/session authority; role changes in phase 98 must use the authoritative membership/capability state.
- `WorkspaceSidebar` currently reflects enabled modules, not member capabilities. API denial must remain authoritative even if a route is hidden.
- `authController.ts` creates verification/reset tokens but still contains placeholder email-send comments. Verification/reset token consumption and session invalidation require real provider and persistence behavior.
- Workspace presets and logistics collections are already seeded through SQL; reuse and reconcile this behavior rather than creating duplicate workspace data.

### Integration Points
- Backend authorization connects through `apps/api/src/core/auth/`, `apps/api/src/core/capabilities/`, and the team/workspaces domain routes.
- Persona selection and role-aware navigation connect through the Workspaces shell, `WorkspaceSidebar`, `AuthContext`, and the existing mobile navigation.
- First-run setup connects to workspace presets, applied presets, seeded collections, and the role-specific landing route.
- Verification and reset connect `authRoutes.ts`, `authController.ts`, `auth_tokens`, the configured email provider, and the Workspaces auth UI.

</code_context>

<specifics>
## Specific Ideas

The user confirmed a persistent active-view switcher: members may move among their assigned views, the last selection is remembered, the switcher stays in the main header, and a revoked view falls back to another allowed view with a notice.
</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase 98 scope.
</deferred>

---

*Phase: 98-persona-workspaces-onboarding-permissions*
*Context gathered: 2026-10-08*
