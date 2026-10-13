---
phase: 98
slug: persona-workspaces-onboarding-permissions
status: draft
shadcn_initialized: false
preset: none
created: 2026-10-08
---

# Phase 98 — UI Design Contract

> Visual and interaction contract for persona switching, role-aware navigation, first-tenant onboarding, and email verification/password reset.

## Scope and Decision Status

This contract covers the Workspaces shell and its existing setup/auth surfaces. It defines how the selected view, authorized navigation, tenant setup, and verification/reset states are presented. It does not design the later operational workflows assigned to phases 99–103, add a second workspace per persona, or treat the selected view as an authorization boundary.

**Confirmed by the user:** members can switch among their assigned views; the last view is saved; owner/admin selects the primary role at assignment; the first view follows that primary role; the switcher remains available in the main header; a revoked view falls back to the first remaining allowed view with a notice; and legacy `carrier`/`shipper` values remain unmapped without new privileges until a mapping is confirmed.

**User-selected temporary boundary:** owner handles ownership and finance; admin handles members and operations. This is a temporary planning default, not a final immutable business policy.

**Provisional defaults from `98-CONTEXT.md`:** exact capability grants for each role, the company-type/preset setup flow, and verification/reset error handling. They are marked provisional below and must remain reviewable during planning and implementation.

## Design System

| Property | Value |
|----------|-------|
| Tool | Tailwind CSS with existing Workspaces styles |
| Preset | None; preserve the current Workspaces visual system |
| Component library | Existing `@vectra/ui`, current app controls, and existing auth/workspace surfaces |
| Icon library | Lucide React |
| Font | Inter |
| Product locale | English, matching `apps/workspaces/src/app/layout.tsx` and Phase 94.1 |

### Component Reuse

- Extend the Workspaces shell, `WorkspaceSidebar`, and shared `Navbar` patterns. Keep the active-view control in the main header at desktop and mobile widths.
- Keep first-tenant setup on the existing full-width `/setup` surface and reuse its preset-card selection pattern, hooks, and buttons.
- Keep sign-in, sign-up, forgot-password, verification, and reset states in the existing Workspaces auth experience. Reuse its `saas-input`, success/error treatment, and loading states.
- Use the existing workspace, preset, auth, and session contexts. Navigation must be derived from authorized capabilities and the tenant's enabled modules, not from a new persona-only navigation system.
- Keep cross-app destinations on the existing `crossAppUrl` pattern. Label external links accessibly and preserve the current tab behavior.
- Do not add a UI package, registry component, or third-party registry block.

## Layout

| Surface | Contract |
|---------|----------|
| Main header and view switcher | Keep a compact, labelled current-view control visible in the header at all breakpoints. On desktop, place it with the authenticated account controls. On mobile, keep the current view and switch action visible in the header itself; opening the options must not require first opening the navigation drawer. Render only views assigned to the member. |
| Desktop navigation | Preserve the Workspaces shell's left navigation and active-route treatment. Build visible links from the intersection of tenant-enabled modules, member capabilities, and routes that exist. Do not use a role title, preset, or selected view as permission proof. |
| Mobile navigation | The header menu must expose the same authorized key modules as desktop, including Dispatch, CRM, Fleet, and Documents when available to that member. Use one navigation model for both sizes. Keep it within the viewport, scrollable when needed, keyboard operable, and closable with Escape; return focus to its trigger. |
| First-tenant setup | Retain the existing full-width setup canvas and responsive preset cards. Separate the single company-type choice from multi-select operational presets. Include a concise progress cue and a final summary/confirmation before applying setup. A skipped or empty preset choice must explain how to enable modules later. |
| Verification gate | Use a focused auth state with Vectra branding and a single next action. Until verification succeeds, do not render tenant operational navigation, tenant data, or role-specific pages. Provide a resend path and a sign-in path. |
| Password reset | Keep the email request state and token-based new-password state in the auth surface. Use a neutral request result, explicit field validation, pending state, and a success state that returns the user to sign-in. |

Primary visual focal points:

- **Authenticated shell:** current view label and the destination links the member can actually use.
- **Onboarding:** the distinction between company type and operational presets, followed by a clear setup summary.
- **Verification/reset:** the required next action and the result of the latest request; never a claim of successful delivery when the provider did not confirm it.

All new and changed surfaces must remain usable at 360px viewport width. No control or error message may require horizontal scrolling. On mobile the current view switch remains discoverable in the header; core navigation is one tap away from the header menu.

## Active View and Navigation Contract

### Switcher behavior

- The switcher is a labelled button/menu or native selection control with the current view named in text. Color or an icon alone cannot convey the current view.
- Its option list contains only the member's assigned views. Do not show unassigned roles as disabled choices.
- Selecting a view changes the displayed experience and landing route, then persists the member's last selected view. It does not change capabilities, tenant identity, or data ownership.
- On first entry, use the member's primary assigned role. The confirmed examples are `Dispatch` for dispatcher and `My Tasks` for driver.
- Owner/admin selects the primary role when assigning roles; it must be one of the member's assigned roles.
- If an assignment change revokes the saved view, select the first remaining allowed view in the server-provided order and show a non-blocking notice naming the new view. Do not leave the member on an unauthorized route.
- If a route/action is denied by the server, show a clear access message and a path back to an allowed view. The API denial remains authoritative for direct URLs and API requests.
- A member with one assigned view still sees its current view in the header; the control may be non-interactive when no alternative is available, with an accessible explanation.

Role names and short view labels should stay consistent across the switcher, page heading, and profile summary. Use `Dispatch` for dispatcher, `Logistics` for logist, `Delivery` for Delivery operator, `My Tasks` for driver, and the role names `Owner`, `Admin`, `Finance`, and `Viewer` for the remaining views. These labels do not imply additional features beyond the routes and actions delivered by the phase.

### Role-aware navigation

The menu is a presentation of server-authorized capabilities, filtered by the selected view and the modules enabled for the tenant. A selected view may organize and prioritize work, but it never grants or removes API rights. Hidden links are not treated as enforcement.

The implementation must keep every exposed route real and honestly described. Do not expose future routes as working features or let a `Coming soon` item bypass role/module filtering. For a supported role whose later operational workflow has not yet shipped, use an existing useful landing page or a truthful, actionable empty state; do not fabricate task data or an “all clear” status.

### Provisional capability presentation

The following reflects the current provisional defaults in `98-CONTEXT.md`, not a user-confirmed role policy:

| Role/view | Provisional presentation rule |
|-----------|-------------------------------|
| Owner | Tenant-wide workspace and finance authority; owner-only account/ownership controls are clearly separated from day-to-day admin tools. |
| Admin | Member and operational settings; can manage ordinary member roles, but cannot transfer ownership or grant/transfer owner/admin privileges. |
| Dispatcher, Logistics, Delivery | Show tenant records and operational modules within the server-granted operational areas. Later-phase workflow links remain absent until those routes exist. |
| Driver | Show only the driver's assigned task surface and related permitted details. Do not show another driver's tasks or tenant-wide lists. |
| Finance | Show finance destinations and eligible invoice actions only when granted by the server. |
| Viewer | Mark the experience `Read-only`; omit mutation controls. Direct mutation attempts remain server-denied. |

For a member assigned multiple roles, the provisional policy combines the capabilities granted by those roles. The selected view filters the experience but does not reduce or increase that combined capability set. Navigation must not visually imply stronger privileges than the server actually grants.

## First-Tenant Onboarding

The following flow is **provisional** pending planning review. It follows the defaults captured in `98-CONTEXT.md` and reuses the existing setup route and preset model.

1. Ask for one primary company type.
2. Recommend one or more operational presets for confirmation; allow multiple presets.
3. Summarize the selected type and presets, explaining that presets enable modules and seed empty collections but do not assign roles or permissions.
4. On completion, show a clear next step and open the home for the member's primary assigned role. A dispatcher lands in Dispatch; a driver lands in My Tasks. The owner/admin completes tenant setup, while each member gets their own role-based home.

Use empty collections only. Do not seed sample clients, loads, invoices, or other fake business records. If no preset is selected, allow the provisional “Skip for now” path and explain how to revisit setup. The company-type question must be visually distinct from role assignment; no step in this setup grants API capabilities.

## Email Verification and Password Reset

These screens use the English Workspaces auth layout. The signed-out and unverified states show no operational data.

### Verification

- After sign-up, direct the user to a focused “check your email” state. A successful provider send may be confirmed; a provider error must show a retry path and must not say the message was sent.
- An unverified signed-in member sees only the verification/resend gate. Resend feedback is neutral so it does not reveal whether an arbitrary email belongs to an account; apply the server's rate limit without exposing account existence.
- Verification success offers `Sign in`/`Continue` and only then returns the member to the authorized home. An expired or invalid link offers a safe resend path and does not reveal tenant/account details.

### Password reset

- The forgot-password request returns the same neutral confirmation for existing and unknown addresses.
- The reset link opens labelled new-password and confirmation fields. Invalid/expired/used links show a neutral recovery path back to request another link.
- After a confirmed reset, state that the password changed and return to sign-in. The old sessions are revoked by the server; the UI does not claim completion until the API confirms success.
- Keep field errors beside the relevant field, preserve values that are safe to retain, and provide a retry path for provider/network failures. Do not display raw provider details, tokens, or account enumeration signals.

## Spacing Scale

Use the existing 4px Workspaces spacing rhythm for new and changed UI. These values match the Phase 94.1 contract.

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon-to-label gaps and compact inline details |
| sm | 8px | Label/control gaps and compact row spacing |
| md | 16px | Default control gaps and card/form content |
| lg | 24px | Form groups and onboarding sections |
| xl | 32px | Page gutters and setup-card gaps on wide screens |
| 2xl | 48px | Major sections where already present |
| 3xl | 64px | Not needed for these surfaces |

Exceptions: preserve established shell/header dimensions and the existing auth/setup layout where changing them would create unrelated churn. New view-switcher, alert, and onboarding spacing uses the scale above.

## Typography

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body | 14px | 400 | 1.5 |
| Label | 12px | 600 | 1.35 |
| Heading | 16px | 600 | 1.4 |
| Display | 24px | 600 | 1.25 |

Use Inter and prefer weights 400 and 600 in new or changed surfaces. Existing tenant/project names may retain their current emphasis. Do not render permission, verification, or recovery explanations in the existing decorative 9–11px text sizes.

## Color

Preserve the Workspaces light/dark tokens established in `globals.css` and Phase 94.1. State, access, and selection are always named in text; color is supplementary.

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#f5f7f8` light / `#111822` dark | Workspace canvas |
| Secondary (30%) | `#ffffff` light / `#18202b` dark | Header, cards, panels, and form surfaces |
| Accent (10%) | `#16804a` light; use the existing primary/green token in dark mode | Primary action, selected view/option, current navigation item, and visible keyboard focus |
| Destructive | `#dc2626` light; use the existing dark red variant in dark mode | Validation/error and destructive states only |
| Neutral text/border | Ink `#18202a` / `#eef2f7`; muted `#697586` / `#a2adba`; border `#e2e7ec` / `#303b49` | Content, supporting text, and dividers |

Accent reserved for: the primary action, current selection/route, and visible focus. Do not assign a different semantic color to each role. Do not signal `Read-only`, email verification, access denial, or a successful reset by color alone.

## Copywriting Contract

Use concise, plain English matching the Workspaces locale. Keep role and view terms consistent. The message must describe the actual server/UI state, not imply capabilities or features that are not present.

| Element | Copy |
|---------|------|
| View switcher label | `Workspace view` |
| Revoked-view fallback notice | `Your assigned views changed. You’re now in {view}.` |
| Access denied heading/body | `You don’t have access to this page.` / `Choose an allowed view or ask your workspace admin to check your access.` |
| Read-only marker | `Read-only` |
| Onboarding heading | `Set up your workspace` |
| Company type prompt | `How does your company primarily operate?` |
| Preset heading/body | `Choose operational presets` / `Select the workflows your team uses. Presets enable modules and create empty collections; they don’t assign member permissions.` |
| Onboarding primary CTA | `Continue` (step flow); `Open workspace` (completion) |
| Onboarding no-preset path | `Skip for now` with nearby copy: `You can choose operational presets later in workspace settings.` |
| Verification heading/body | `Check your email` / `If this address needs verification, you’ll receive a link shortly.` |
| Verification resend CTA | `Resend verification email` |
| Verification provider error | `We couldn’t send that email. Please try again.` |
| Verification success | `Email verified. Sign in to continue.` |
| Forgot-password CTA | `Send reset link` |
| Forgot-password neutral result | `If an account matches that address, you’ll receive a reset link shortly.` |
| Reset form heading/CTA | `Create a new password` / `Update password` |
| Reset success | `Your password has been updated. Sign in with your new password.` |
| Expired/used reset link | `This reset link is no longer valid. Request a new one to continue.` |
| Generic retry error | `We couldn’t complete that request. Please try again.` |
| Destructive confirmation | No new destructive action is introduced by this phase. |

`Check your email` and neutral resend/reset copy must not appear after a provider failure as though delivery succeeded. Use an assertive, visible error message when the provider confirms failure; do not expose provider names, internal error text, token values, or whether an arbitrary email is registered.

## Interaction and Accessibility

- Use semantic buttons, links, selects, and labelled form inputs. The view control has an accessible name, exposes the current selection and expanded state, and supports keyboard selection without pointer-only hover.
- Keep keyboard focus visible at the established Workspaces focus contrast (at least 3:1 against adjacent colors). Maintain logical focus order across header controls, nav, setup steps, and auth forms.
- Announce view-change/fallback notices through a polite live region. Announce verification/reset success politely and validation/provider errors with an assertive alert region.
- A mobile navigation drawer has dialog/navigation semantics, an accessible name, visible close control, Escape handling, focus containment while open, and focus return to the trigger. Every authorized key module is reachable at 360–390px without horizontal scroll.
- Give all onboarding cards radio/checkbox semantics consistent with single company-type and multiple preset selection. The selected state includes a check/label as well as a border/background change.
- Associate each auth field with a visible label and its validation message. Password visibility controls and icon-only actions have accessible names. Loading and submission states announce progress and prevent duplicate submissions.
- Target WCAG AA contrast: 4.5:1 for normal text and 3:1 for large text and non-text controls. Statuses use visible text and icon/structure, never color alone.
- Keep page titles, switcher labels, and navigation names consistent for screen-reader and visual users.

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | None | Not required |
| Third-party registries | None | Not required |

No registry or third-party component blocks are planned. Use existing `@vectra/ui`, Workspaces controls, and Lucide icons.

## Recommendations and Provisional Defaults

- The owner/admin boundary is a user-selected temporary planning default; preserve that status through implementation planning and confirm before it becomes an immutable production policy.
- Exact role-capability grants remain provisional from `98-CONTEXT.md`; legacy `carrier`/`shipper` must remain unmapped and receive no new privileges until explicitly mapped.
- The two-part onboarding distinction (one company type, multiple operational presets), preset recommendations/confirmation, empty collections, and skip path are provisional.
- Exact nav destinations for Finance, Delivery, and other views should use only real routes and capabilities available in this phase. Do not present the later operational phases as already delivered.
- The verify/resend and password-reset copy/state rules follow the provisional neutral-response, provider-failure, and post-reset-sign-in defaults in `98-CONTEXT.md`.
- No palette, component library, or custom persona colors were requested; the existing Workspaces tokens, Inter, Tailwind controls, and Lucide icons are the baseline.

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Checker:** GSD UI-checker role emulation; six dimensions passed on 2026-10-08.
**Approval:** approved 2026-10-08
