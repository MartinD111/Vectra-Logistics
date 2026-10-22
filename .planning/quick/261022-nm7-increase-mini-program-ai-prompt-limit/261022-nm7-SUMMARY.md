---
status: complete
quick_id: 261022-nm7
description: Increase mini-program AI prompt limit
date: 2026-10-22
---

# Summary

Raised mini-program AI prompts from 4,000 to 12,000 characters in both the new-program form and the builder. Added a live character count in the builder and updated the launcher hint. The project-page AI limit and assembled request/context guards remain unchanged.

## Validation

- Reviewed the source diff and confirmed the project-page validator remains at 4,000 characters.
- Workspaces build completed sufficiently for `next start -p 3001` to report ready.
- Automated tests were not run.

## Follow-up

The user requested a browser refresh. The in-app browser security policy denied access to the localhost tab, so I stopped without trying another browser surface or workaround. The Workspaces server is running on port 3001; the user can refresh the tab manually.
