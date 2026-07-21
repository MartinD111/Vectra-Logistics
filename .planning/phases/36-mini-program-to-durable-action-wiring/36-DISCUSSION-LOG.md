# Phase 36: Mini Program to Durable Action Wiring - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-21
**Phase:** 36-Mini Program to Durable Action Wiring
**Areas discussed:** Which action kinds are wireable, Idempotency & double-click behavior, Builder authoring surface, Invoke feedback UX

---

## Which Action Kinds Are Wireable

| Option | Description | Selected |
|--------|-------------|----------|
| Restrict to workflow.run + notification.create | Matches Phase 35's D-01 — only 2 kinds have real handlers | ✓ |
| Allow all 4, let 501s surface naturally | Simpler validation, but predictable confusing 501 errors | |
| Allow all 4, flag the 2 stubs in UI | Middle ground, marks unimplemented kinds visibly | |

**User's choice:** Restrict to `action.workflow.run` + `action.notification.create`

| Option | Description | Selected |
|--------|-------------|----------|
| Run-workflow button | Bound to `durableAction: { kind: 'action.workflow.run' }`, matches success criterion #3 | ✓ |
| Send-notification button | Simpler payload, doesn't exercise workflow_run path | |
| Both, as two separate bindings | More surface area, doubles plugin/manifest work | |

**User's choice:** Run-workflow button as primary proof-of-concept

| Option | Description | Selected |
|--------|-------------|----------|
| Narrow the type itself | Zod/manifest schema rejects unimplemented kinds outright | ✓ |
| Runtime warning only | Full ActionKind union kept, UI warns but doesn't block | |

**User's choice:** Narrow the type itself

| Option | Description | Selected |
|--------|-------------|----------|
| Derive allowed list from handler registration | Single source of truth, tracks future handler additions | ✓ |
| Hardcode the 2-kind list | Simple literal union, risk of drift in future phases | |

**User's choice:** Derive from handler registration

**Notes:** Directly carries forward Phase 35's D-01 decision (`action.workflow.run` was included early specifically because Phase 36 calls it immediately).

---

## Idempotency & Double-Click Behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Fresh key per click + disable control while in-flight | Matches existing automations page.tsx pattern | ✓ |
| Key stable for block instance's lifetime | Would wrongly dedupe a deliberate second click later | |
| Key derived from click timestamp bucket | Couples correctness to a magic time window | |

**User's choice:** Fresh `crypto.randomUUID()` per click + disable guard

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, click-scoped key + disable guard satisfies it | Rules out keying by workflowId alone | ✓ |
| No — stricter scoping needed | | |

**User's choice:** Yes, satisfied

| Option | Description | Selected |
|--------|-------------|----------|
| Re-enable with a fresh key | Each click is a new, independent interaction | ✓ |
| Keep the same key for one retry | Backend dedupes accidental double-submit, adds complexity | |

**User's choice:** Re-enable with a fresh key

| Option | Description | Selected |
|--------|-------------|----------|
| You decide — Claude's technical call | Ref vs state left to planning/implementation | ✓ |
| Ref-based lock explicitly required | | |

**User's choice:** Claude's discretion

---

## Builder Authoring Surface

| Option | Description | Selected |
|--------|-------------|----------|
| Runtime-wiring only, one hand-authored proof-of-concept | Matches roadmap success criteria scope exactly | ✓ |
| Add a minimal builder UI now | More surface area, not scoped by MPA-01/MPA-02 | |

**User's choice:** Runtime-wiring only

| Option | Description | Selected |
|--------|-------------|----------|
| New example plugin, purpose-built | Follows EXAMPLE_PLUGINS seed pattern | ✓ |
| Retrofit an existing plugin/button | Only viable if a suitable candidate exists | |

**User's choice:** New example plugin

| Option | Description | Selected |
|--------|-------------|----------|
| Capture as a deferred idea | Track for future builder-UI phase/backlog | ✓ |
| No need to track | | |

**User's choice:** Capture as deferred idea

| Option | Description | Selected |
|--------|-------------|----------|
| Builtin, always visible | origin: 'builtin', matches EXAMPLE_PLUGINS seeding | ✓ |
| Hidden/internal-only for this phase | | |

**User's choice:** Builtin, always visible

---

## Invoke Feedback UX

| Option | Description | Selected |
|--------|-------------|----------|
| Toast/inline confirmation + merge returned vars | Reuses existing DynamicBlockView merge-back pattern | ✓ |
| Silent success, only visible via merged data change | Risk of looking like nothing happened | |

**User's choice:** Toast/inline confirmation + merge returned vars

| Option | Description | Selected |
|--------|-------------|----------|
| Inline error toast with short human-readable message | One consistent pattern, no leaked HTTP details | ✓ |
| Distinct handling per failure type | More precise, more UI states to design/test | |

**User's choice:** Inline error toast, consistent pattern

| Option | Description | Selected |
|--------|-------------|----------|
| Claude finds and reuses the existing pattern | Per reuse-over-rebuild convention | ✓ |
| I have a specific component/pattern in mind | | |

**User's choice:** Claude finds and reuses existing toast pattern

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, visible loading indicator | Prevents control looking unresponsive during round-trip | ✓ |
| Just disabled, no spinner needed | | |

**User's choice:** Visible loading indicator

---

## Claude's Discretion

- Ref-vs-state implementation choice for the in-flight double-click guard.
- Locating and reusing the existing toast/notification component in the workspaces app.
- Exact shape of `durableAction.configFrom` mapping and whether `correlationId` is added to the invoke envelope — validate against Phase 35's actual shipped code, not just the pre-implementation `.planning/research/ARCHITECTURE.md` draft.

## Deferred Ideas

- Visual builder UI (settings panel) for configuring a `durableAction` binding on a mini-program control — not built in Phase 36; authors currently need a hand-edited manifest.
