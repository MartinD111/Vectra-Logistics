---
name: close-session
description: "End-of-session wrap-up for this repo: syncs STATE.md, lessons.md, todos, and the phase handoff file with evidence-backed (file:line / commit-sha) detail, writes out any implementation plan discussed but not yet on disk, commits everything, then outputs a self-contained resume prompt for a fresh chat. Trigger on any clear signal the user is ending the session: 'close session', 'end session', 'wrap up (session)', 'prepare for new chat', 'new chat instance', 'session handoff', 'let's stop here', 'I'm done for today'."
argument-hint: "[optional: anything specific to flag before closing]"
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Grep
  - Glob
---

<objective>
Close out the current chat session so a brand-new chat instance can resume with zero re-derivation and zero hallucination risk: every persisted fact must trace to a file:line, a commit sha, or a direct quote from this conversation — never a paraphrase-from-memory of what "probably" happened.

Concretely, in one pass:
1. Reconcile `.planning/STATE.md` (position, decisions, blockers) with what actually happened this session.
2. Append to `.planning/context/lessons.md` only if something genuinely non-obvious surfaced.
3. Reconcile `.planning/todos/` (close finished ones, capture new ones found this session).
4. Write/update the active phase's `.continue-here.md` handoff — including the FULL text of any implementation plan that was discussed/agreed in conversation but never written to a `PLAN.md`, so nothing has to be re-planned cold.
5. Commit everything.
6. Emit a ready-to-paste "new chat" prompt.

This is a project skill (`.claude/skills/close-session/`), not part of the global GSD package — it orchestrates existing GSD primitives (`gsd-tools.cjs state/commit/list-todos`, the `.continue-here.md` convention `/gsd-resume-work` already understands) rather than inventing a parallel state system. Reuse over rebuild.
</objective>

<tooling>
All state mutation goes through the existing CLI, not hand-edited YAML, so timestamps/formatting stay consistent with every other GSD workflow in this repo:

```
GT="node C:/Users/marti/.claude/get-shit-done/bin/gsd-tools.cjs"
```

Relevant subcommands (run `$GT <cmd>` with no args to see required fields if unsure):
- `$GT state json` / `$GT progress` — current milestone/phase/plan/task position
- `$GT state add-decision "<summary>"` — append a decision to STATE.md's Accumulated Context
- `$GT state add-blocker "<text>"` / `$GT state resolve-blocker "<text>"`
- `$GT state record-session` — stamps last-session/resume-file fields
- `$GT list-todos` — enumerate `.planning/todos/pending/*`
- `$GT commit "<msg>" --files <paths...>` — commit (respects `commit_docs` config)
- `$GT current-timestamp full --raw` — timestamp for handoff frontmatter
- `$GT generate-slug "<title>" --raw` — slug for new todo filenames

If a subcommand's exact flags are unclear, run it bare first — it prints the required argument list.
</tooling>

<process>

<step name="gather_evidence">
Before writing anything, collect hard evidence — do not rely on recalled conversation summary alone:

```bash
git status --short
git diff --stat
git log --oneline -20
```

```
$GT state json
$GT progress
$GT list-todos
```

Detect the active phase directory (most recently touched plan/summary):
```bash
ls -lt .planning/phases/*/PLAN.md .planning/phases/*/SUMMARY.md 2>/dev/null | head -1
```

Also check for placeholder/incomplete summaries that would mislead a resuming session:
```bash
grep -l "To be filled\|placeholder\|TBD" .planning/phases/*/*.md 2>/dev/null || true
```

Cross-reference this against the actual conversation: for every claim you're about to persist ("implemented X", "decided Y", "blocked on Z"), attach one of:
- a file path + line number/range (`apps/api/src/domains/plugins/plugins.service.ts:142`)
- a commit short-hash from the `git log` above
- a direct quote of what the user said, if it's a decision/preference with no code artifact yet

If you cannot attach one of these, do not write the claim down — flag it to the user instead and ask, rather than guessing.
</step>

<step name="short_circuit">
If `git status --short` is empty AND nothing decision-worthy or blocking happened this session (pure discussion/read-only work), say so plainly and skip straight to <step name="resume_prompt">. Don't manufacture STATE.md/lessons.md churn for a session that didn't change anything — that's noise a future session has to read through for nothing.
</step>

<step name="update_state">
For each genuinely new decision found in `gather_evidence`, run:
```bash
$GT state add-decision "<decision>, because <reason> — see <evidence>"
```

For each genuinely new blocker (something stuck, needs human action, external dependency):
```bash
$GT state add-blocker "<blocker text> — <evidence>"
```

For any blocker resolved this session:
```bash
$GT state resolve-blocker "<matching blocker text>"
```

If phase/plan/task progress moved, reflect it (via `$GT state update-progress` or `$GT state advance-plan`, matching whatever the actual position is per `gather_evidence` — don't guess percentages).

Finally:
```bash
$GT state record-session
```
</step>

<step name="update_lessons">
Read `.planning/context/lessons.md`. Append a new numbered entry **only if** this session surfaced something that meets the bar already used in that file: a gotcha, an invariant, a false assumption that cost time, a pattern worth defaulting to next time. Do NOT add an entry for routine "we built X" — that's what `git log` and SUMMARY.md are for.

Every new entry must cite evidence inline (file:line, commit sha, or the exact command that failed/succeeded) exactly like existing entries in that file do (see entries #8 and #9 for the expected density of detail).

If nothing qualifies, skip this step and say so in the final summary — don't pad the file.
</step>

<step name="reconcile_todos">
```bash
$GT list-todos
```

For each pending todo that this session actually resolved: move `.planning/todos/pending/<file>.md` to `.planning/todos/completed/<file>.md` (`git mv`), citing the commit/file that resolved it.

For anything discovered this session that's out of scope for right now but shouldn't be lost (a deferred fix, a follow-up idea, a known gap), write a new file following the existing format:

```markdown
---
created: [timestamp from $GT current-timestamp full --raw]
title: [3-10 words]
area: [api|ui|database|testing|docs|planning|tooling|general — infer from files touched]
files:
  - [path:lines]
---

## Problem
[enough context for a future session to understand cold]

## Solution
[approach hint, or "TBD"]
```
at `.planning/todos/pending/[date]-[slug].md` (slug via `$GT generate-slug`).
</step>

<step name="write_handoff">
Determine the handoff path the same way `/gsd-pause-work` does:
- Active phase directory found in `gather_evidence` → `.planning/phases/XX-name/.continue-here.md`
- No active phase but active spike/sketch/deliberation → that directory's `.continue-here.md`
- Otherwise → `.planning/.continue-here.md`

Write (or overwrite) it using this structure — this format is what `/gsd-resume-work` already parses, so staying compatible means either entry point works later:

```markdown
---
context: [phase|spike|sketch|deliberation|research|default]
phase: XX-name
task: [current task]
total_tasks: [N]
status: [in_progress|blocked|ready_to_plan|...]
last_updated: [timestamp]
---

# BLOCKING CONSTRAINTS — Read Before Anything Else
- [ ] CONSTRAINT: [name] — [what] — [evidence] — [required mitigation]
(remove this section entirely if none apply — don't leave a template placeholder)

<current_state>
[Exact position, in one paragraph. Cite the evidence.]
</current_state>

<completed_work>
- [task/thing done] — evidence: [file:line or commit sha]
</completed_work>

<remaining_work>
- [specific next task, not vague]
</remaining_work>

<decisions_made>
- [decision] — because [reason] — evidence: [quote or file:line]
</decisions_made>

<blockers>
- [blocker] — [status/workaround] — evidence: [what]
</blockers>

## Implementation Plan (if one was discussed but not yet committed to a PLAN.md)
[Paste the FULL plan verbatim: concrete steps, exact file paths, function/endpoint names,
schema changes, sequencing. This is the section that saves the next session from re-deriving
a plan you already worked out together. Do not compress this to a summary — completeness
here is the entire point of this skill. If the plan already lives in a PLAN.md, link it
instead of duplicating: "See .planning/phases/XX/XX-0N-PLAN.md — plan already written, follow
it as-is."]

## Required Reading (in order)
1. `.planning/STATE.md`
2. This file
3. [phase CONTEXT.md / PLAN.md / RESEARCH.md paths relevant to resuming]
4. `.planning/context/lessons.md` — cross-session gotchas

<next_action>
Start with: [the single, specific first action]
</next_action>
```

If an implementation plan was discussed in this conversation in enough detail that it should become a real `PLAN.md` (not just a handoff note), write it as one instead of only inlining it in the handoff — that keeps it discoverable by `/gsd-plan-phase`/`/gsd-execute-phase` later too. Use the inline-in-handoff form only for plans too provisional to commit as a formal PLAN.md yet.
</step>

<step name="commit">
```bash
$GT commit "wip: session close - [one-line context]" --files [handoff-path] .planning/STATE.md .planning/context/lessons.md .planning/todos
```
Only pass paths that actually changed.
</step>

<step name="resume_prompt">
Emit a single fenced block the user can paste verbatim into a new chat. Populate every bracket from the evidence gathered above — no placeholders, no guessing:

```
Resuming work on [project name from .planning/PROJECT.md] ([repo dir]).

Read these first, in order, before doing or suggesting anything:
1. .planning/STATE.md — milestone/phase position, decisions, blockers
2. [handoff path written this session] — exact resume point, written [timestamp]
3. [any phase CONTEXT.md / PLAN.md / RESEARCH.md paths relevant — only if a plan exists]
4. .planning/context/lessons.md — cross-session gotchas (esp. entries [N], [N])

Position: Milestone [X] ([name]), Phase [N] — [phase name], Plan [P]/[total], Task [T]/[total].

This session:
- [accomplishment] — [file:line or commit sha]
- [accomplishment] — [file:line or commit sha]

Decisions made: [bullet list, or "none new"]
Open blockers: [bullet list, or "none"]
Next action: [the exact next_action from the handoff]

Do not re-plan anything already specified in the files above — follow them as-is. If something
in those files looks stale or wrong, say so explicitly rather than silently deviating.
```

Then give a short (2-4 line) human-readable confirmation above it: what got updated (STATE.md +N decisions, lessons.md +N entries or "no new lessons", todos +N pending/+N completed, handoff path, commit sha) — not a restatement of the whole session.
</step>

</process>

<success_criteria>
- [ ] Every persisted claim (STATE.md decision/blocker, lessons.md entry, handoff field) carries a file:line, commit sha, or direct quote — nothing written from vague recall
- [ ] `.planning/context/lessons.md` only grew if something genuinely non-obvious happened; no padding
- [ ] Any implementation plan discussed but not yet on disk is captured in FULL (not summarized) in the handoff or a new PLAN.md
- [ ] Todos reconciled: resolved ones moved to completed/, new ones captured with enough context to act on cold
- [ ] Handoff file written at the correct path and in the format `/gsd-resume-work` already understands
- [ ] Everything committed
- [ ] Final resume prompt is fully populated (no unfilled brackets) and self-contained enough that a fresh chat needs no further Q&A to start working
</success_criteria>
