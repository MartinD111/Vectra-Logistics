---
id: 261006-gqh
status: complete
date: 2026-10-06
---

# Expose the existing Kanban board in the project-page slash command

## Goal

Make the maintained, collection-backed board discoverable from the project-page `/` block picker as “Kanban board” and searchable with `kanban`, without exposing the legacy config-only board.

## Scope

- Rename the active `collection-view` palette item to “Kanban board”.
- Add `kanban` as a search term for that item.
- Keep the legacy `kanban` block hidden; existing documents must continue rendering through its migration gate.
- Correct the existing rich-text editor callback-ref type that prevents the slash-command workspace from type-checking.
- Add focused tests for discoverability, search, and the selected block kind.

## Tasks

1. Update the collection-backed board’s palette metadata and slash-menu search keywords; add focused unit coverage.
2. Run the focused tests and workspace type check/build as practical, then verify in the browser that `/` → search `kanban` offers the board.

## Acceptance checks

- Searching the block picker for `kanban` returns the collection-backed board with the title “Kanban board”.
- Selecting its palette item creates a `collection-view` block, not the deprecated config-only `kanban` block.
- The existing hidden legacy block remains renderable for old pages.
- No existing page or collection data is modified during browser verification.

## Verification

- Focused slash-menu regression test passed.
- Workspaces TypeScript check passed.
- `git diff --check` passed.
- Live browser verification was unavailable: a separate Workspaces tab showed the sign-in/project-not-found shell. No login was attempted and no project data was changed.
