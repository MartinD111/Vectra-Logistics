# Phase 38: AI-Authored Draft Plugins - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-26
**Phase:** 38-AI-Authored Draft Plugins
**Areas discussed:** Authoring entry point & UX, Validation failure handling, Capability consent for AI plugins, Plugin identity & iteration

---

## Authoring entry point & UX

| Option | Description | Selected |
|--------|-------------|----------|
| New button in the plugin palette | Dedicated "Ask AI to build a block" entry in the builder's palette | |
| New standalone page/panel | Separate "AI Plugin Builder" page like the existing AI settings page | |
| You decide | Claude picks based on least disruptive placement during planning | ✓ |

**User's choice:** You decide.

| Option | Description | Selected |
|--------|-------------|----------|
| Freeform text description only | Single textarea, AI infers everything | ✓ |
| Freeform text + structured hints | Text + optional group/action pickers | |

**User's choice:** Freeform text description only.

| Option | Description | Selected |
|--------|-------------|----------|
| Prompt only | AI has no dataset context | |
| Prompt + available column names | Pass current program's known dataset columns as extra context | ✓ |

**User's choice:** Prompt + available column names.

| Option | Description | Selected |
|--------|-------------|----------|
| Reuse /ai/complete | Build the manifest-authoring system prompt and call the existing completion proxy | ✓ |
| New dedicated endpoint | New POST /api/v1/plugins/generate wrapping prompt-building server-side | |

**User's choice:** Reuse /ai/complete.

**Notes:** No further questions — moved to next area.

---

## Validation failure handling

| Option | Description | Selected |
|--------|-------------|----------|
| Show validation errors, offer retry | Display specific validateManifest() errors plainly, let user retry manually (no auto-retry loop — DEF-02 is v2) | ✓ |
| Generic failure message only | Hide raw validator errors behind a generic message | |

**User's choice:** Show validation errors, offer retry.

| Option | Description | Selected |
|--------|-------------|----------|
| No limit | Each click is an independent AI call, mirrors Phase 36's per-click idempotency pattern | ✓ |
| Small cap (3-5 per draft) | Prevents runaway AI spend but needs new state tracking | |

**User's choice:** No limit.

| Option | Description | Selected |
|--------|-------------|----------|
| Same as a validation failure | JSON-parse errors folded into the same error-handling path | ✓ |
| Distinct error message | Separate "AI response wasn't understandable" case | |

**User's choice:** Same as a validation failure.

**Notes:** Moved to next area after 3 questions (no 4th needed).

---

## Capability consent for AI plugins

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — AI can declare it, just starts ungranted | AI may author durableAction bindings; install forces zero confirmed grants regardless of declared set | ✓ |
| No — AI generation excludes durableAction entirely | System prompt never mentions durableAction; simpler v1, defers to a future phase | |

**User's choice:** Yes — AI can declare it, just starts ungranted.

| Option | Description | Selected |
|--------|-------------|----------|
| New AI-origin exception path | install() special-cases origin === 'ai' to force confirmed_action_kinds = [] | ✓ |
| Auto-install as part of authoring, skip /install endpoint | New "author" endpoint creates plugin_versions + ungranted plugin_installs directly | |

**User's choice:** New AI-origin exception path.

**Notes:** Both this and the next question ended up informing D-11 (author-and-save as its own transaction) in CONTEXT.md — the two options aren't mutually exclusive in the final design; planning should read D-09/D-11 together.

| Option | Description | Selected |
|--------|-------------|----------|
| New 'grant capabilities' action on the install | Small new endpoint/UI action to confirm+write grants later, no version bump | ✓ |
| Not built this phase — defer the UI | AIP-03 satisfied by staying ungranted; no grant-later UI this phase | |

**User's choice:** New 'grant capabilities' action on the install.

---

## Plugin identity & iteration

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-generated from title + random suffix | User never sees/edits the id directly | |
| User-editable before save | AI suggests an id; user can review/edit before persisting | ✓ |

**User's choice:** User-editable before save.

| Option | Description | Selected |
|--------|-------------|----------|
| Preview first, then explicit Save/Discard/Regenerate | Nothing persisted until explicit Save | ✓ |
| Immediately persisted on successful generation | Rows created the moment validation passes | |

**User's choice:** Preview first, then explicit Save/Discard/Regenerate.

| Option | Description | Selected |
|--------|-------------|----------|
| Always 1.0.0 + reject on id collision | Block Save with a clear error on collision | |
| Always 1.0.0 + auto-append suffix on collision | Auto-disambiguate rather than blocking | ✓ |

**User's choice:** Always 1.0.0 + auto-append suffix on collision.

**Notes:** After this area, user confirmed ready for context capture — no additional gray areas explored.

---

## Claude's Discretion

- Authoring entry-point UI placement (palette button vs. standalone page).
- Whether "author + save" is one new transactional service method or a "create version" step feeding into `install()`'s AI-origin exception.
- Exact "grant capabilities" endpoint shape/route placement.
- AI system-prompt content/structure and JSON-mode constraint strictness.
- Auto-generated id/suffix scheme (initial suggestion and collision disambiguation).

## Deferred Ideas

None beyond what REQUIREMENTS.md already places in v2 (DEF-02 self-validation retry loop, DEF-03 dry-run preview for side-effecting actions) — discussion stayed within phase scope.
