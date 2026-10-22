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
- Automated tests and browser refresh were not run; the active browser may contain an unsent prompt.
