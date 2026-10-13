---
id: 261006-ipg
status: complete
date: 2026-10-06
---

# Replace mock Templates tab with real Mini Program starters

## Goal

Make the Templates tab a truthful, usable launch point by showing the actual Mini Program starters and directing users into the existing program-creation flow.

## Evidence

- `TemplatesTab` uses hard-coded names, run counts, and update dates; folder counts call `Math.random()` during render.
- Search, folder selection, Create, Clone, and Use controls currently have no behavior.
- `apps/workspaces/src/lib/miniProgram/templates.ts` already defines the available starters, including descriptions, icons, accents, and coming-soon status.
- `/programs` already creates and opens a program from a selected starter but does not accept a starter from the Templates tab.
- `/programs/page.tsx` has a pre-existing `workspace-dashboard` class change; preserve it and make only additive query-selection changes there.

## Scope

- Render the existing `STARTERS` as the source of template cards; implement search, hide invented usage metrics, and disable coming-soon starters honestly.
- Make “Use” navigate to `/programs?template=<starter-id>` and make the existing creation page open with that starter selected.
- Replace unsupported Clone/Create Template actions with a real “Manage Mini Programs” destination.
- Do not create programs automatically, add a template backend, or modify any user's programs during testing.

## Tasks

1. Replace the static/mock Templates tab with searchable `STARTERS` cards and working links into `/programs`.
2. Add safe query handling to the existing program creation page so an available starter preselects the form without submitting it.
3. Add focused tests for available, coming-soon, and unknown starter query values.
4. Run focused tests and Workspaces typecheck; verify tab/link behavior in the browser without creating a program.

## Verification

- Starter query tests — 2 passed for available, coming-soon, and unknown IDs.
- Dashboard fleet-summary regression tests — 2 passed; Workspaces TypeScript check passed.
- Live Templates view shows real starter descriptions, working search, and disabled planned starters without fake counts or run dates.
- Live “Use starter” opened `/programs?template=manager` with Records Manager selected; the form was closed without submission, so no program was created.
- Scoped `git diff --check` passed; the pre-existing `workspace-dashboard` class change in `/programs/page.tsx` was preserved.

## Done Checks

- Templates shown are the real reusable starters defined by the application.
- Search and navigation actions work; unsupported actions are removed or clearly disabled.
- Selecting a starter never creates a program until the user explicitly submits the existing form.
