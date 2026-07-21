# Phase 36: Mini Program to Durable Action Wiring - Context

**Gathered:** 2026-07-21
**Status:** Ready for planning

<domain>
## Phase Boundary

Mini programs gain the ability to trigger real durable actions/workflows through the already-shipped Phase 35 `actions` domain (`POST /api/v1/actions/invoke`), via an additive `durableAction` manifest field. The browser sandbox (Web Worker) stays pure — it never calls the backend; only the trusted main-thread runtime, after the sandbox returns, makes the durable call. Proves the actions foundation against a real caller. Requirements: MPA-01, MPA-02.

No new capabilities beyond this: a visual builder UI for authoring `durableAction` bindings, plugin persistence (Phase 37), AI-authored plugins (Phase 38), and connector lifecycle (Phase 40) all build on top of or alongside this phase but are out of scope here.

</domain>

<decisions>
## Implementation Decisions

### Which Action Kinds Are Wireable
- **D-01:** `durableAction.kind` is restricted to the 2 `ActionKind`s with real handlers today — `action.workflow.run` and `action.notification.create`. `action.record.update` and `action.connector.invoke` are still 501 stubs (per Phase 35 D-01/D-02) and must not be authorable in Phase 36.
- **D-02:** The restriction is enforced by narrowing the type itself (Zod schema on the manifest's `durableAction.kind` field), not a runtime-only warning. `validateManifest()` rejects a manifest referencing an unimplemented kind outright — matches the project's existing closed-vocabulary/defense-in-depth pattern (Phase 35's Zod + DB CHECK).
- **D-03:** The frontend's allowed-kinds list must be derived from (or kept in lockstep with) which `ActionKind`s actually have a non-stub handler on the backend, not a second hardcoded list that future phases (adding `record.update`, then Phase 40 adding `connector.invoke`) must remember to update separately.
- **D-04:** The primary proof-of-concept scenario is a "run workflow" button: a mini-program control bound to `durableAction: { kind: 'action.workflow.run' }`, triggering a real saved automation end-to-end into a `workflow_run` row — directly matches success criterion #3 and is why Phase 35 included `action.workflow.run` early (D-01 in 35-CONTEXT.md).

### Idempotency & Double-Click Behavior
- **D-05:** The runtime generates a fresh `crypto.randomUUID()` idempotency key at the click-handler's entry (not per-block-instance, not per-workflow) and disables the bound control while the invoke call is in flight. This matches the existing `apps/workspaces/src/app/automations/page.tsx` pattern (fresh key per click + UI disable guard providing the actual dedup protection).
- **D-06:** This satisfies the roadmap's "idempotency key is scoped to the actual user interaction, not the workflow" criterion — keying by `workflowId` alone would collapse all runs into one dedup bucket forever, which fresh-per-click avoids.
- **D-07:** On invoke failure (network error, 403 no-grant, 501, validation error), the control re-enables with a fresh key on the next click. Each click is treated as a fully independent interaction — no retry-with-same-key logic.
- **D-08:** Whether the in-flight guard uses a synchronous ref or React state is left to Claude's technical judgment during planning/implementation — not a product decision.

### Builder Authoring Surface
- **D-09:** Phase 36 is runtime-wiring only. No visual/settings-panel UI for configuring a `durableAction` binding ships this phase. Scope is: the additive manifest field + type/validation, the runtime's post-sandbox call to `POST /actions/invoke`, and one hand-authored proof-of-concept plugin manifest using the field.
- **D-10:** The proof-of-concept is a new, purpose-built example plugin (e.g., a "Run Workflow" button), following the existing `EXAMPLE_PLUGINS` seed pattern — not a retrofit of an existing plugin.
- **D-11:** The proof-of-concept plugin is `origin: 'builtin'` — always seeded, visible to every company, same as the rest of `EXAMPLE_PLUGINS` — not hidden/internal-only.

### Invoke Feedback UX
- **D-12:** On success: a toast/inline confirmation, plus the runtime merges any returned data into the player's `rows`/`vars` — reusing the existing merge-back pattern `DynamicBlockView` already applies after a sandbox call.
- **D-13:** On failure (403 no-grant, 501 stub, validation error, network error): one consistent inline error toast with a short, human-readable message (e.g., "This action isn't available yet" for 501, "Not permitted" for 403) — not raw HTTP status codes, and not per-failure-type bespoke UI states.
- **D-14:** While the invoke call is in flight, the bound control shows a visible loading indicator (not just inertly disabled) so the click's effect is legible to the user.

### Claude's Discretion
- Ref-vs-state implementation for the in-flight double-click guard (D-08).
- Locating and reusing the existing toast/notification component in the workspaces app for success/failure feedback (D-12/D-13) — research should find the existing pattern rather than inventing a new one, per the project's reuse-over-rebuild convention.
- Exact shape of `durableAction.configFrom` (the sandbox-vars-to-action-config mapping) and whether a `correlationId` field is added to the invoke envelope alongside the idempotency key — `.planning/research/ARCHITECTURE.md` proposes a concrete shape; planning should follow it unless it finds a reason not to, but should verify it against Phase 35's actual shipped `actions.service.ts`/`dto/actions.dto.ts`, not just the pre-implementation draft (see Canonical References note below).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, Platform Vision/Five Engines framing
- `.planning/REQUIREMENTS.md` — MPA-01, MPA-02 full requirement text
- `.planning/ROADMAP.md` §"Phase 36: Mini Program to Durable Action Wiring" — goal, dependencies, and the 4 success criteria this phase must satisfy

### Phase 35 (actions domain — already shipped, this phase's real caller target)
- `.planning/phases/35-action-capability-foundation/35-CONTEXT.md` — D-01/D-02 scoping only `action.notification.create` and `action.workflow.run` with real handlers; D-06 grant model shape
- `.planning/phases/35-action-capability-foundation/35-VERIFICATION.md` — confirms `POST /api/v1/actions/invoke` works end-to-end; **flags a known non-blocking defect (CR-01)**: `action.workflow.run`'s handler doesn't check the delegated workflow run's own `status` before treating it as success, so a business-failed workflow run is currently recorded/audited as `succeeded`. Explicitly noted in the verification report as not blocking Phase 36's success criteria, but planning should be aware the invocation's `status` field is not fully trustworthy for this one kind yet.
- `apps/api/src/domains/actions/actions.routes.ts`, `actions.service.ts`, `actions.types.ts`, `dto/actions.dto.ts` — the real, already-implemented backend surface this phase calls into. Read these directly rather than relying solely on the pre-implementation research draft below.

### Pre-Phase-35 Research Draft (validate against, don't treat as settled)
- `.planning/research/ARCHITECTURE.md` §"Pattern 1: Sandbox stays pure..." and §"Key Flow 1" (lines ~122-199) — proposes the `durableAction?: { kind; configFrom }` manifest shape and the sandbox-stays-pure runtime pattern this phase should follow. **Caveat:** this doc was written before Phase 35 was planned/executed and describes a backend invocation flow (`insertDurableEvent`, `actionExecutors[kind]` lookup) that differs from what Phase 35 actually shipped (no `event_outbox` row for actions — `action_invocations`' own UNIQUE constraint is the durability guarantee, per 35-CONTEXT.md D-03/Phase 35's locked decision). The frontend-facing pattern (sandbox purity, manifest field shape, runtime-makes-the-call) is still valid; the backend flow description is stale — planning should read the real Phase 35 code, not this doc, for backend behavior.
- `.planning/research/SUMMARY.md` — milestone-level research summary; same staleness caveat applies to any Phase-35-backend-flow specifics.

### Existing Frontend Patterns to Reuse
- `apps/workspaces/src/app/automations/page.tsx:23-25,182` — existing (imperfect) idempotency-key + disable-guard pattern for a manual workflow trigger button; the closest existing analog for D-05/D-06/D-07
- `apps/workspaces/src/lib/api/workflows.api.ts:69-84` — the `[domain].api.ts` client pattern a new `actions.api.ts` should mirror

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts:46-72` — `PluginBlockManifest`/`PluginLogic` types; `durableAction` is a genuinely new, additive field here (no existing action/side-effect field exists yet). `UiNode` already has a `{ node: 'button'; label; action }` primitive (line ~36) — the natural attachment point.
- `apps/workspaces/src/lib/miniProgram/plugins/sandbox.ts:17-20,26-149` — real hardened Web Worker sandbox; nukes `fetch`/`XMLHttpRequest`/`WebSocket` at the prototype level. Current `SandboxOutput { rows?, vars? }` is data-only with no action-invocation vocabulary — Phase 36 must invent that on the manifest, not inside the sandbox.
- `apps/workspaces/src/components/.../DynamicBlockView.tsx:63-93` — `runAction()` calls `runInSandbox` and merges `{rows, vars}` back into runtime state via `useRuntime()`. This is the natural seam for the post-sandbox `POST /actions/invoke` call.
- `apps/workspaces/src/lib/miniProgram/blocks.ts:18-38,209-238` / `runtime.tsx:50-100` — ordered `Block[]` union with sequential `evaluate()` fold; `PluginBlockInstance` is the existing seam for plugin blocks. No new block *kind* is needed — `durableAction` extends the plugin block's manifest/logic, not `BLOCK_REGISTRY`.

### Established Patterns
- `[domain].api.ts` client pattern (see `workflows.api.ts`): `const BASE = '/api/v1/...'`, thin `apiFetch<T>()` wrappers, typed request/response interfaces mirroring backend DTOs.
- Domain layering on the backend (already shipped for `actions`): controller → service → repository → types → routes, DTOs in `dto/` with Zod schemas.

### Integration Points
- New `apps/workspaces/src/lib/api/actions.api.ts` calling `POST /api/v1/actions/invoke` (per `actions.routes.ts`).
- `manifest.ts`'s `PluginBlockManifest` gains the additive `durableAction?: { kind; configFrom }` field.
- `DynamicBlockView.tsx`'s `runAction()` (or an equivalent runtime-level hook) becomes the call site for the post-sandbox durable-action invocation.

</code_context>

<specifics>
## Specific Ideas

No specific visual/UI references beyond reusing whatever toast/notification pattern already exists in the workspaces app (left to Claude's discretion to locate). The concrete proof-of-concept is a "Run Workflow" button plugin — a mini-program control that, on click, invokes a real saved automation via `action.workflow.run` and lands a genuine `workflow_run` row.

</specifics>

<deferred>
## Deferred Ideas

- **Visual builder UI (settings panel) for configuring a `durableAction` binding** on a mini-program control — not built in Phase 36. Authors currently need a hand-edited manifest to use this field. Worth remembering for whoever eventually builds the visual mini-program builder's action-binding UX.

### Reviewed Todos (not folded)
None — no todos matched Phase 36 (`gsd-sdk query todo.match-phase 36` returned 0 matches).

</deferred>

---

*Phase: 36-Mini Program to Durable Action Wiring*
*Context gathered: 2026-07-21*
