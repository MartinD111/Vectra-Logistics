---
id: 261006-ipg
status: complete
date: 2026-10-06
---

# Templates tab now uses real Mini Program starters

Replaced random folder counts, invented run/date metadata, and inert template controls with the application's actual Mini Program starter catalog, functional search, honest planned-state labels, and links into the existing program builder. Choosing a starter opens the builder form with that starter selected; creation still requires explicit form submission.

## Verification

- Starter query tests — 2 passed.
- Dashboard summary regression tests — 2 passed.
- Workspaces TypeScript check — passed.
- Live browser check — real starters and search shown; Records Manager preselected; form closed without creating a program.
- Scoped `git diff --check` — passed. Existing styling edit in `/programs/page.tsx` preserved.

## Files

- `apps/workspaces/src/components/workspaces/TemplatesTab.tsx`
- `apps/workspaces/src/app/programs/page.tsx`
- `apps/workspaces/src/lib/miniProgram/templates.ts`
- `apps/workspaces/src/lib/miniProgram/templates.test.ts`
