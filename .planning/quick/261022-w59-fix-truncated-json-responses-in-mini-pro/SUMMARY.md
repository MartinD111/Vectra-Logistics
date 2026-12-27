---
status: complete
completed: 2026-10-22
---

# Recover from invalid planning JSON

The user's live conversation showed only their DVH brief and `Unterminated string in JSON at position 589 (line 8 column 15)`, before any accepted plan. Planning used an unguarded JSON.parse and a 1,800-token response allowance, with no regeneration path. The exact provider truncation cause was not recorded; malformed planning output was confirmed.

Planning now requests compact, escaped JSON with a 4,096-token allowance. Invalid syntax, incomplete plans and invalid routing regenerate once from the exact original request and capability contract, with an 8,192-token allowance. A second invalid response yields an understandable planning error. Provider failures propagate without schema retries. Cancellation covers the complete operation. JSON fragments are never completed or interpreted heuristically.

## Checks

- 55/55 focused Workspaces tests passed, including five added planning regressions for truncated strings, repeated invalid responses, provider failures, cancellation and escaped request budgets.
- Workspaces production build and TypeScript validation passed.
- Restarted the owned localhost:3001 process; new server exec session is 1430.
- Preserved the complete 4,037-character user brief from the visible DOM before refreshing, then resubmitted the same brief through the actual workspace AI.
- Real browser result: valid plan, generation, one proposal validation repair, then Review with 16 validated changes. The generated proposal was left unapplied; saved program remained the empty program titled `zded`.
- Screenshot: `C:/Users/marti/.codex/visualizations/2026/10/22/01a163ef-6309-72c0-9d98-8fd401f35f93/dvh-json-fixed.png`.

## Limits

The result explicitly discloses partial support. This task repairs planning JSON handling; it does not add the missing runtime features for VIN-list lookup, destination totals/cards or split TXT exports. No full DVH application or wider human checkpoint is signed off.

Changes remain uncommitted alongside the existing interdependent Mini Program work. Unrelated dirty files were preserved.
