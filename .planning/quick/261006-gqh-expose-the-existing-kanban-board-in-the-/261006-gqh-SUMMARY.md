---
id: 261006-gqh
status: complete
date: 2026-10-06
---

# Expose the existing Kanban board in the project-page slash command

## Result

- The collection-backed board is now labeled “Kanban board” and is discoverable by searching `kanban` or `tasks` in the `/` palette.
- The deprecated config-only `kanban` block remains hidden from new insertions and continues to be available to existing pages through its migration renderer.
- Corrected the existing rich-text editor callback-ref type so the Workspaces app type-checks.

## Verification

- `npm run test:web -- slashMenu.test.ts` — passed.
- `npx tsc --noEmit --incremental false -p apps/workspaces/tsconfig.json` — passed.
- `git diff --check` — passed.
- Live browser smoke test was deferred because the available Workspaces tab required sign-in and did not resolve the project. No authentication was attempted and no page data was changed.
