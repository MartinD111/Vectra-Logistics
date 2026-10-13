---
status: resolved
trigger: "Okej nadaljuj s prenovo"
created: 2026-10-04
updated: 2026-10-05
---

## Symptoms

Expected: continuous Notion-style mini-program editing with inline AI task selection and reversible human-reviewed edits.
Actual: old AI generation remains a fixed modal and whole-config append/replace flow. Closing ignores replies but does not cancel transport; capability states are conflated.
Reproduction: open mini-program builder, click Generate with AI.
Timeline: legacy flow remains after first unified-canvas package. No user error message supplied.

## Current Focus

hypothesis: Replace modal generator with bounded declarative proposal review; actual abort, revision guards and atomic validation prevent unsafe late changes.
next_action: bounded mini-program slice verified; continue project-page canvas/copilot integration separately.
reasoning_checkpoint:
  hypothesis: "The fixed modal whole-config parser causes nested-window review and loses bounded edit/revision ownership."
  confirming_evidence:
    - "AiGeneratePanel renders a fixed overlay and calls append/replace with newly generated IDs."
    - "Its close only increments a request counter; no signal or captured draft revision exists."
  falsification_test: "Synthetic late replies or invalid selected operations must never mutate a draft; acceptance must be one undo step."
  fix_rationale: "Replace the whole-config seam with strict staged operations, actual abort and monotonic revision checks."
  blind_spots: "Live provider quality and full cross-device accessibility require independent browser/practitioner evidence."
tdd_mode: false
goal: find_and_fix
commit_docs: false (concurrent dirty worktree; no commits this session)

## Evidence

- 2026-10-04: Phase4 UI contract independently approved in active workstream. Existing provider seam selected; no new SDK required.
- 2026-10-04: apiFetch and completeLocal lack a signal; useAiComplete only returns config and complete. Old401 can clear a newer token session.
- 2026-10-04: ROOT CONTRACTREADY received; reread completed AI-SPEC and approved UI-SPEC. Root transport ready. Additional safety boundary forbids AI code/plugin inserts/updates and nested code steps, while preserving existing unchanged code.
- 2026-10-04: Root implemented bounded request lifetime, real signal forwarding through the previously option-dropping workspace wrapper, capability states and session/unmount abort. Five targeted tests pass, including cloud/local signal propagation, pre-cancel, timeout, late replies, queued stale identity and old-token401 isolation. Three-app typecheck passed before delegated UI changes.

## Resolution

root_cause: Fixed-overlay whole-config generation had no operation approval, revision ownership or actual transport cancellation. Workspace API wrapper silently dropped request options. Late401 could clear a newer login.

fix: Replaced modal with inline task/prompt and inert per-operation review under the canvas title. Strict insert/update/move/remove/metadata patches validate atomically, including selected subsets and explicit backward sources. Stable IDs/untouched fields preserved. No generated code/plugin insertion or updates. Human-readable transform/field summaries; JSON only behind Edit. Shared history and monotonic revision protect edit+Undo conflicts; explicit repeated opener intents remount/cancel prior work. Real cloud/local signal forwarding,60s request bounds and auth/session/unmount guards. Only disclosed config/prompt sent, not runtime inputs/results/variables. Apply refreshes existing ordinary preview but does not save/run/export.

verification: Frontend100/100; targetedAPI11/11; all-three-app typecheck; API build; workspace production build; scoped lint and diff-check passed. Production /programs/[id]184kB (previous package179kB, original480kB), /run156kB. Existing automations/builder client-deopt warning unchanged. Independent browser synthetic fixture exercised open/focus, readable review, partial/all approval, Undo, stale-after-Undo, malformed edited JSON with valid independent subset, selected-block task, rejection, cancellation, availability states/retry, Escape/focus. Widths360/768/1440 had scrollWidth equal clientWidth345/753/1425; no dialog; AI actions≥44px. Light/dark inspected. Fixture removed, owned dev processes stopped, tab closed and viewport reset.

limitations: No live-provider quality/latency test, successful backend save/reopen or production deployment. Client abort does not guarantee provider cancellation/billing cessation. Existing custom code/plugins and regexp/large-row execution safety/performance are not certified. Selected task still sends bounded full disclosed program config; oversize programs refuse honestly, not truncate. Human practitioner/a11y sign-off and full project-page/Phase3/4 work remain outstanding. No packages, commits, SQL/business-data mutations or duplicate credit-risk enforcement.

Implementation details: .planning/workstreams/workspace-notion-ai-rework/phases/04-inline-ai-copilot/04-IMPLEMENTATION.md.
