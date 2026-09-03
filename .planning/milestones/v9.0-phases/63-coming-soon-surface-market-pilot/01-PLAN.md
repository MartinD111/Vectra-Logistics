---
wave: 1
depends_on: []
autonomous: true
requirements:
  - UX-01
  - UX-02
files_modified:
  - apps/workspaces/src/components/common/ComingSoonBadge.tsx
  - apps/workspaces/src/components/common/ComingSoonPlaceholder.tsx
  - apps/workspaces/src/components/layout/WorkspaceSidebar.tsx
  - apps/workspaces/src/lib/miniProgram/templates.ts
  - apps/workspaces/src/app/(routes)/dispatch/page.tsx
  - apps/workspaces/src/app/routes/page.tsx
  - apps/workspaces/src/app/marketplace/page.tsx
  - apps/workspaces/src/app/(fleet)/management/page.tsx
must_haves:
  - Coming Soon badge and muted styling in WorkspaceSidebar for delayed modules.
  - ComingSoonPlaceholder prevents pseudo-execution and mock actions on delayed pages.
  - Mini program template catalogue clearly badges upcoming templates as Coming Soon.
---

# Phase 63: Coming Soon Surface & Market Pilot - Wave 1 Coming Soon UI Surface

<task>
  <read_first>
    - apps/workspaces/src/components/layout/WorkspaceSidebar.tsx
  </read_first>
  <action>
    Create `apps/workspaces/src/components/common/ComingSoonBadge.tsx`.
    Implement a reusable badge rendering "Coming Soon" in subtle, professional typography:
    `text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400 border border-gray-200/80 dark:border-slate-700/80`.
    Create `apps/workspaces/src/components/common/ComingSoonPlaceholder.tsx`.
    Implement a full-page placeholder container with:
    - Module icon and title.
    - Status badge `<ComingSoonBadge />`.
    - Descriptive text stating that the module is scheduled in the upcoming roadmap and has no partial or mock execution paths active in this release.
    - Two call-to-action buttons: "Back to Command Center" (links to `/dashboard`) and "Browse Projects" (links to `/projects`).
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/common/ComingSoonBadge.tsx` contains `Coming Soon`
    - `apps/workspaces/src/components/common/ComingSoonPlaceholder.tsx` imports `ComingSoonBadge`
    - `apps/workspaces/src/components/common/ComingSoonPlaceholder.tsx` contains `/dashboard`
    - `apps/workspaces/src/components/common/ComingSoonPlaceholder.tsx` contains `/projects`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/components/layout/WorkspaceSidebar.tsx
  </read_first>
  <action>
    Update `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx`.
    Update `SidebarItem` interface to add optional `comingSoon?: boolean`.
    Mark delayed logistics modules with `comingSoon: true`:
    - `My Fleet` (`/fleet` or `/management`)
    - `Marketplace Intelligence` (`/marketplace`)
    Add explicit entries for `Dispatching` (`/dispatch`, icon: Truck, comingSoon: true) and `Routes` (`/routes`, icon: Navigation, comingSoon: true) if not present or module-flagged.
    In `renderItem`:
    When `it.comingSoon` is true:
    - Apply muted styling (`opacity-60 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300`).
    - Render `<ComingSoonBadge />` alongside the item label.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx` contains `comingSoon?: boolean`
    - `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx` imports `ComingSoonBadge`
    - `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx` contains `opacity-60`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/lib/miniProgram/templates.ts
  </read_first>
  <action>
    Update `apps/workspaces/src/lib/miniProgram/templates.ts`.
    Add `comingSoon?: boolean` to `StarterTemplate` interface.
    Add future templates with `comingSoon: true` to showcase planned roadmap expansions:
    - `Carrier EDI & Telematics Sync` (comingSoon: true)
    - `Dynamic Route & Load Optimizer` (comingSoon: true)
    Update mini program builders and lists to display `<ComingSoonBadge />` and disable selection/creation for items where `comingSoon: true`.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/lib/miniProgram/templates.ts` contains `comingSoon?: boolean`
    - `apps/workspaces/src/lib/miniProgram/templates.ts` contains `Carrier EDI`
  </acceptance_criteria>
</task>

<task>
  <read_first>
    - apps/workspaces/src/app/(routes)/dispatch/page.tsx
    - apps/workspaces/src/app/routes/page.tsx
    - apps/workspaces/src/app/marketplace/page.tsx
    - apps/workspaces/src/app/(fleet)/management/page.tsx
  </read_first>
  <action>
    Update delayed pages to mount `<ComingSoonPlaceholder />`:
    - `apps/workspaces/src/app/(routes)/dispatch/page.tsx`
    - `apps/workspaces/src/app/routes/page.tsx`
    - `apps/workspaces/src/app/marketplace/page.tsx`
    - `apps/workspaces/src/app/(fleet)/management/page.tsx`
    Ensure that no interactive mock drag-and-drop or fake dispatch actions remain active. All actions must cleanly defer to the placeholder view.
  </action>
  <acceptance_criteria>
    - `apps/workspaces/src/app/(routes)/dispatch/page.tsx` imports `ComingSoonPlaceholder`
    - `apps/workspaces/src/app/routes/page.tsx` imports `ComingSoonPlaceholder`
    - `apps/workspaces/src/app/marketplace/page.tsx` imports `ComingSoonPlaceholder`
    - `apps/workspaces/src/app/(fleet)/management/page.tsx` imports `ComingSoonPlaceholder`
  </acceptance_criteria>
</task>
