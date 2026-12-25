---
status: complete
completed: 2026-12-24
pilot_acceptance: human_needed
---

# Workspace pilot 110A integration

The implementation and synthetic regression are complete. Operator acceptance with a representative dataset remains open. See [the pilot runbook and sample workbooks](../../../docs/workspace-pilot.md).

## Delivered

- `207e352` scopes project actions to the initiating identity, waits for current page data before initializing an editor and validates the server response before clearing a draft. An empty recovery draft over a nonempty page requires a decision. A historical empty-page report motivated these protections. Its original cause was never established.
- `1955f63` reuses the AI launcher from the project, preserves project and workspace while creating a program, and opens the linked player with execution history.
- `ad78b96` retains a scoped request UUID across same-tab reloads, handles completion replay and separates users' program status in workflow lists. Manual browser-assisted execution remains explicit.
- `5578c5c` limits local Qwen3 JSON generation overhead and constrains page responses to the patch format. The existing parser and explicit review remain authoritative. Cloud payloads exclude local schema metadata.
- `cc87171` adds a repeatable Playwright test, sample spreadsheets and acceptance instructions.

## Verification

- Isolated PostgreSQL setup had no pending migrations. Existing 095 and 096 contracts passed. No operational migrations or provider configuration changes were made.
- API build, all frontend typechecks, Workspaces production build and scoped lint passed. The normal API run passed 929 with five LTL checks cancelled on a Python startup timeout. A focused rerun passed 5/5. A full rerun with TS_NODE_TRANSPILE_ONLY=true after typechecking passed 934/934. The web suite passed 798/798 including three runner tests. After the final local model changes, 29 focused AI tests and a fresh Workspaces build and lint passed.
- `node scripts/test-workspace-pilot.mjs --restore --local-ai` passed. The browser created a project and page, rejected and applied proposals, undid and redid, recovered an interrupted save, created and reviewed a project program, imported two actual XLSX files, exported 2500 + 1200 = 3700 kg and reopened the linked program. It published a workflow, lost the completion response, retried after reload and received a single persisted result. Paused history remained readable.
- A second user and company could not access private inputs or results. A fresh 390px browser login reopened the edited page. A separate PostgreSQL restore retained the page, program association and output. All temporary users and companies are disposable.
- The main scenario uses controlled AI responses. A separate page in the same disposable company used an actual local Ollama qwen3:4b proposal through Workspaces, explicit review, save and reopen. Gemini and a fresh provider-generated two-workbook program still require operator verification.

Global 97.11-09, broader 104, operational 110B and public release remain open. No live mailbox, driver or dispatch operation was activated.
