# Phase 36: Mini Program to Durable Action Wiring - Research

**Researched:** 2026-07-21
**Domain:** Frontend trust-boundary wiring (Web Worker sandbox → trusted React runtime → existing REST domain), no new backend surface
**Confidence:** HIGH — every claim below is grounded in direct reads of the actual shipped Phase 35 backend and the actual shipped Mini Program v2 frontend code, not the pre-Phase-35 draft.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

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
- Locating and reusing the existing toast/notification component in the workspaces app for success/failure feedback (D-12/D-13) — research should find the existing pattern rather than inventing a new one, per the project's reuse-over-rebuild convention. **Research finding: no shared/centralized toast component exists in `apps/workspaces`** — every existing usage (`TreeUndoToast.tsx`, `KanbanMigrationGate.tsx`'s inline toast) is a component-local `useState` + `setTimeout`-driven auto-dismissing `fixed bottom-6 right-6 z-50` div, styled per-context (green for success, red/amber for error). This phase should follow that same component-local pattern rather than introducing a new shared toast service.
- Exact shape of `durableAction.configFrom` (the sandbox-vars-to-action-config mapping) and whether a `correlationId` field is added to the invoke envelope alongside the idempotency key — `.planning/research/ARCHITECTURE.md` proposes a concrete shape; planning should follow it unless it finds a reason not to, but should verify it against Phase 35's actual shipped `actions.service.ts`/`dto/actions.dto.ts`, not just the pre-implementation draft. **Research finding:** the real backend has no `correlationId` field on the invoke envelope at all (`ActionInvokeEnvelopeSchema` = `{ action_kind, input, idempotency_key }` only) — `correlation_id` is generated server-side via `createDurableEventEnvelope`/`ctx.requestId`, never accepted from the client. Do not add a client-supplied `correlationId` field; it would be silently ignored by the real DTO (extra keys are simply not read, since `ActionInvokeEnvelopeSchema` has no `.strict()` but also has no field to receive it).

### Deferred Ideas (OUT OF SCOPE)
- **Visual builder UI (settings panel) for configuring a `durableAction` binding** on a mini-program control — not built in Phase 36. Authors currently need a hand-edited manifest to use this field. Worth remembering for whoever eventually builds the visual mini-program builder's action-binding UX.

</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| MPA-01 | A mini program can invoke a real durable action via an additive `durableAction` manifest field; the browser sandbox returns a plain data descriptor only, and the trusted main-thread runtime makes the durable call — no plugin-authored code ever executes server-side. | Architecture Patterns §Pattern 1 (confirmed sandbox purity unchanged); Code Examples §manifest field + validation addition; Common Pitfalls #1 (closed-vocabulary enforcement mechanism) |
| MPA-02 | A mini-program-triggered action runs end-to-end into a real `workflow_run`, with the idempotency key scoped to the actual user interaction so a repeated click does not double-execute. | Common Pitfalls #2/#3 (grant + active-workflow preconditions for the end-to-end proof), #4/#5 (idempotency key generation and dual-key handling); Validation Architecture §Phase Requirements → Test Map |

</phase_requirements>

## Summary

Phase 36 adds exactly one new frontend capability: an additive `durableAction` field on `PluginBlockManifest` that, when present on a plugin's button primitive, causes the trusted main-thread runtime (never the Web Worker sandbox) to call the already-shipped `POST /api/v1/actions/invoke` endpoint after the sandbox call returns. No backend code changes are needed or in scope — Phase 35 shipped a complete, working `actions` domain with two real (non-501) handlers: `action.notification.create` and `action.workflow.run`. The entire phase is: (1) a manifest type + Zod-narrowed validation addition, (2) a new `actions.api.ts` client, (3) a runtime-level call site (most naturally inside or alongside `DynamicBlockView.tsx`'s existing `runAction()`), (4) a fresh-per-click idempotency key + disable/loading-state guard mirroring the existing (imperfect) pattern in `automations/page.tsx`, and (5) one new hand-authored `origin: 'builtin'` example plugin ("Run Workflow") added to `EXAMPLE_PLUGINS` that proves the whole chain into a real `workflow_run` row.

The single biggest risk for planning is **not** the frontend wiring — it's that the backend's two-layer authorization (coarse `action.invoke` capability, which is a no-op pass for any authenticated company user, PLUS a fine-grained per-`(tenant, action_kind)` grant row in `installed_action_grants`) means **a brand-new company has zero grants by default**. There is no seed migration inserting a default grant, and Phase 36 explicitly has no builder/admin UI for creating one (that's deferred). Without a grant for `action.workflow.run` already existing for the test tenant, every invocation attempt will 403 before ever reaching the workflow — this must be surfaced as a manual/checkpoint step (create the grant via `POST /api/v1/actions/grants` as a workspace admin, mirroring Phase 35's own D-04 manual verification) rather than assumed away.

The second point of attention: the pre-Phase-35 `ARCHITECTURE.md` draft's backend-flow description (`insertDurableEvent`, `actionExecutors[kind]`, per-kind capability like `workflow.run` gating `action.workflow.run` specifically) is **stale**. The real shipped `actions.service.ts` does none of that — it uses a static `ACTION_HANDLERS` registry, never touches `event_outbox`, and the only capability check inside `actionsService.invoke` is the coarse `action.invoke` gate; the fine-grained gate is the `installed_action_grants` lookup, not a second named capability. (There IS a second, unrelated capability check — `workflowsService.manualRun` internally calls `assertCapability(ctx, 'workflow.run')` — but this fires deep inside the `action.workflow.run` handler, is also a no-op pass for any authenticated company user today, and is not something Phase 36 needs to work around.)

**Primary recommendation:** Add `durableAction?: { kind: ActionKind; configFrom: Record<string,string> }` to `PluginBlockManifest`, narrow `kind` via `z.enum(['action.notification.create','action.workflow.run'])` (not the full 4-member backend `ActionKind` union) inside `validateManifest()`, add `apps/workspaces/src/lib/api/actions.api.ts` mirroring `workflows.api.ts`'s shape, wire the post-sandbox call into `DynamicBlockView.tsx`'s existing `runAction()`, and ship one new `origin: 'builtin'` "Run Workflow" plugin in `examples.ts`. Flag the missing default grant as a required manual/checkpoint step before end-to-end proof.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Manifest `durableAction` field + closed-vocabulary validation | Browser / Client (`manifest.ts`) | — | Structural validation is a pure, client-side, synchronous check — same tier as the existing `validateManifest()` |
| Sandbox execution of `logic.source` (rows/vars transform) | Browser / Client (Web Worker, `sandbox.ts`) | — | Unchanged this phase; sandbox never sees `durableAction` |
| Post-sandbox durable-action HTTP call | Frontend Server tier is N/A here — this is Browser / Client (main thread, `DynamicBlockView.tsx` / `runAction()`) | API / Backend (receiving end) | The "trusted runtime" in this phase's own vocabulary is still browser-side JS running on the main thread (not inside the Worker) — Next.js here has no SSR involvement; this is a client component (`'use client'`) making a fetch call, same tier as every other `[domain].api.ts` caller |
| Action kind vocabulary, authorization, durability, audit | API / Backend (`actions` domain) | Database / Storage (`action_invocations`, `installed_action_grants`) | Already fully shipped in Phase 35; Phase 36 only calls into it, never modifies it |
| `workflow_run` creation | API / Backend (`workflows` domain, called from inside the `action.workflow.run` handler) | Database / Storage | Delegated-to, not re-implemented; confirmed real (non-stub) call in `actions.handlers.ts` |
| Idempotency-key generation + in-flight disable/loading guard | Browser / Client (React component state/ref) | — | Client-generated per click, exactly like `automations/page.tsx`'s `makeRunKey()` |
| Toast/inline feedback on success/failure | Browser / Client (component-local state, no shared toast service exists) | — | See "Don't Hand-Roll" — there is no shared toast component to reuse; the established pattern is itself component-local |

## Standard Stack

No new external packages are introduced by this phase. Everything needed already ships in the monorepo:

### Core (already present, reused as-is)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `zod` | 4.3.6 (existing, `apps/api`) | Narrows `durableAction.kind` to implemented `ActionKind`s at manifest-validation time | Already the project's sole validation library; `dto/actions.dto.ts` already uses `z.enum(ACTION_KINDS)` for the identical closed-vocabulary pattern |
| `lucide-react` | 0.294.0 (existing, `apps/workspaces`) | `Loader2` (in-flight spinner), `CheckCircle2`/`AlertTriangle` (toast icons) | Already imported in `DynamicBlockView.tsx` and every existing local-toast implementation (`KanbanMigrationGate.tsx`, `TreeUndoToast.tsx`) |
| Browser `crypto.randomUUID()` | native | Fresh per-click idempotency key | Already the exact mechanism `actions.service.ts`/`workflows.service.ts` use server-side as their own fallback; no `uuid` npm package needed client-side (Node's `uuid` 9.0.1 dependency is server-only) |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@vectra/api-client`'s `apiFetch`/`ApiError` | in-repo package (existing) | HTTP calls + typed error status | Exactly the pattern every other `[domain].api.ts` file uses; `ApiError.status` (403/501/400/network) is what D-13's message-mapping switches on |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Component-local `useState`/`useRef` in-flight guard (D-08 discretion) | A generic "async action button" hook shared across the app | No such hook exists today; inventing one is out of scope — `automations/page.tsx`'s inline pattern is the precedent to follow, not a new abstraction |
| Zod `z.enum` narrowing on `durableAction.kind` | A second hardcoded string array duplicated from `ACTION_KINDS` | Explicitly rejected by D-03 — the frontend allowed-kinds list must not drift from which kinds have real handlers; see Common Pitfalls |

**Installation:** None required — no `npm install` step for this phase.

**Version verification:** Not applicable (no new packages).

## Package Legitimacy Audit

Not applicable — this phase installs zero external packages. All functionality is built from libraries already present and verified in the existing lockfile (`zod`, `lucide-react`, `@vectra/api-client`).

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Browser tab (apps/workspaces, 'use client')                             │
│                                                                           │
│  User clicks "Run Workflow" button (UiNode: button, action id)           │
│         │                                                                │
│         ▼                                                                │
│  DynamicBlockView.runAction(actionId)                                   │
│    1. generate ONE fresh idempotencyKey = crypto.randomUUID()           │
│    2. disable control / show loading spinner (busyAction state)         │
│    3. await runInSandbox(manifest.logic.source, {rows, config, vars,   │
│       actionId})  ──────────────► [Web Worker: no fetch/XHR/WS/etc.]   │
│         │  returns { rows?, vars? }  (plain data only)                  │
│         ▼                                                                │
│    4. if manifest.durableAction present:                                │
│         map durableAction.configFrom against {config, vars, sandbox    │
│         output} → build action_kind-specific `input` object            │
│         ▼                                                                │
│    5. actionsApi.invoke({ action_kind, input, idempotency_key })        │
│         │  (main thread, NOT the sandbox — trust boundary preserved)   │
│         ▼                                                                │
│  ══════════════ HTTP: POST /api/v1/actions/invoke ══════════════════   │
│         ▼                                                                │
│ apps/api: authenticateToken → requireCapability('action.invoke')        │
│    (coarse gate — passes for any authenticated company user)            │
│         ▼                                                                │
│ actionsService.invoke:                                                   │
│    a. Zod-parse outer envelope + per-kind input schema                  │
│    b. findGrant(tenantId, action_kind) — 403 if none (fine-grained gate)│
│    c. BEGIN; createOrFindInvocation (idempotent on tenant+kind+key)     │
│    d. if new: ACTION_HANDLERS[kind](ctx, input)                        │
│         └─ 'action.workflow.run' → workflowsService.manualRun(...)      │
│              → REAL workflow_runs + workflow_run_steps row              │
│    e. insertStep, markComplete; COMMIT                                  │
│    f. recordEvent() (audit trail, outside the transaction)              │
│         ▼                                                                │
│  ◄══════ 201 { invocation, steps } (BOTH succeeded AND business-logic   │
│           failed cases resolve here with status:'succeeded'|'failed' — │
│           only a 501 handler error rethrows as a rejection) OR          │
│           4xx/5xx { error } (pre-transaction validation/grant/network)  │
│         ▼                                                                │
│ DynamicBlockView (back on main thread):                                 │
│    - resolved AND invocation.status === 'succeeded': merge returned     │
│      vars into rt.setVars(...), show success toast (component-local,    │
│      auto-dismiss)                                                       │
│    - resolved BUT invocation.status !== 'succeeded' (e.g. 'failed'):    │
│      treat identically to a thrown error — show error toast using      │
│      invocation.error_text, re-enable control with a FRESH key         │
│    - rejected (network error, 403 no-grant, 501 stub): map              │
│      ApiError.status → short message, show error toast, re-enable      │
│      control with a FRESH key ready for next click                     │
└─────────────────────────────────────────────────────────────────────────┘
```

### Recommended Project Structure

No new directories. Additions land inside existing files/folders:

```
apps/workspaces/src/
├── lib/
│   ├── api/
│   │   └── actions.api.ts                  # NEW — mirrors workflows.api.ts
│   └── miniProgram/
│       └── plugins/
│           ├── manifest.ts                 # MODIFIED — add durableAction field + validation
│           ├── durableAction.ts            # NEW — mapConfigFrom/buildActionInput/mapActionErrorMessage
│           └── examples.ts                 # MODIFIED — add "Run Workflow" builtin plugin
└── components/
    └── miniProgram/
        └── DynamicBlockView.tsx            # MODIFIED — runAction() gains post-sandbox invoke step
```

### Pattern 1: Sandbox stays pure; runtime makes the durable call (confirmed still valid)

**What:** `sandbox.ts`'s Web Worker nukes `fetch`/`XMLHttpRequest`/`WebSocket`/etc. at the prototype level (`DENY` array, `nuke()` function, lines 36-58). A plugin's `logic.source` runs inside `new Function(...)` in that neutered global scope — it structurally cannot reach the network. `SandboxOutput` is `{ rows?: Row[]; vars?: Record<string, unknown> }` — a plain, JSON-round-tripped data descriptor (line 82: `JSON.parse(JSON.stringify(result))`), with no action-invocation vocabulary at all.

**When to use:** Every mini-program button that needs to reach the backend. The sandbox call happens first (for any `rows`/`vars` side effects the plugin's own JS wants to compute), and the durable-action call happens second, entirely outside the Worker, driven by the manifest's new `durableAction` field which the sandbox never receives.

**Example (manifest addition):**
```typescript
// Source: apps/workspaces/src/lib/miniProgram/plugins/manifest.ts (existing shape)
// durableAction is NEW and additive — does not change PluginLogic.
export interface PluginBlockManifest {
  // ...existing fields unchanged (id, version, title, description, icon, group,
  // settingsSchema, uiSchema, logic, origin)...

  /** Optional: a real backend action this block's button triggers, invoked by
   *  the TRUSTED main-thread runtime AFTER the sandbox call returns — the
   *  sandbox itself never sees this field or calls the network. */
  durableAction?: {
    /** Restricted to ActionKinds with a real (non-501) handler today.
     *  MUST be validated with a closed enum, not a free string. */
    kind: 'action.notification.create' | 'action.workflow.run';
    /** Maps sandbox output vars / block config keys -> the action's `input` shape. */
    configFrom: Record<string, string>;
  };
}
```

**Call site (extending the existing `runAction`) — updated to reflect the real `actions.service.ts` success/failure envelope:**
```typescript
// Source: apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx (existing runAction, to be extended)
async function runAction(actionId: string) {
  if (!manifest) return;
  const clickKey = crypto.randomUUID(); // D-05: fresh per click, not per block/workflow
  setBusyAction(actionId); setError(null); setSuccessMessage(null);
  try {
    const out = await runInSandbox(manifest.logic.source, { rows: dataset, config: block.config, vars: rt.state.vars, actionId });
    if (out.rows) rt.setPluginOutput(block.id, out.rows);
    if (out.vars && Object.keys(out.vars).length > 0) rt.setVars(out.vars);

    if (manifest.durableAction) {
      const mergedVars = { ...rt.state.vars, ...(out.vars ?? {}) };
      const input = buildActionInput(manifest.durableAction.kind, manifest.durableAction.configFrom, { config: block.config, vars: mergedVars }, clickKey);
      const detail = await actionsApi.invoke({
        action_kind: manifest.durableAction.kind,
        input,
        idempotency_key: clickKey,
      });
      // IMPORTANT: actions.service.ts resolves this promise with
      // invocation.status: 'failed' (HTTP 201) for most business-logic
      // failures inside a handler (e.g. an invalid target workflow) — only
      // a 501 handler error rethrows as a rejection. A resolved response is
      // NOT proof of success; branch on invocation.status explicitly.
      if (detail.invocation.status !== 'succeeded') {
        setError(detail.invocation.error_text ?? 'Action could not run');
      } else {
        setSuccessMessage('Action completed'); // D-12
        rt.setVars({ workflowRunId: detail.invocation.id, workflowRunStatus: detail.invocation.status }); // D-12 merge-back
      }
    }
  } catch (e) {
    setError(mapActionErrorMessage(e)); // D-13: short, human-readable, not raw HTTP status
  } finally {
    setBusyAction(null); // control re-enables; NEXT click gets a fresh clickKey (D-07)
  }
}
```

### Pattern 2: `[domain].api.ts` client — mirror `workflows.api.ts` exactly

**What:** Every domain's frontend client is a thin object of typed `apiFetch<T>()` wrappers, no class, no React-specific code.

**Example:**
```typescript
// Source: apps/workspaces/src/lib/api/workflows.api.ts:69-84 (existing pattern to mirror)
import { apiFetch } from './client';

export type ActionKind = 'action.notification.create' | 'action.workflow.run'; // Phase 36 subset only

export interface ActionInvokeRequest {
  action_kind: ActionKind;
  input: Record<string, unknown>;
  idempotency_key: string;
}

export interface ActionInvocationDetail {
  invocation: { id: string; status: 'queued' | 'running' | 'succeeded' | 'failed'; error_text: string | null; /* ...rest mirrors actions.types.ts ActionInvocationRow */ };
  steps: Array<{ id: string; status: string; error_text: string | null; /* ... */ }>;
}

const BASE = '/api/v1/actions';

export const actionsApi = {
  invoke: (data: ActionInvokeRequest) =>
    apiFetch<ActionInvocationDetail>(`${BASE}/invoke`, 'POST', data),
};
```

### Anti-Patterns to Avoid

- **Calling `/actions/invoke` from inside the sandbox worker or from `logic.source`:** Structurally impossible today (network is nuked) and must stay that way — do not add a "special case" bridge from the Worker's `postMessage` back to a network call. The runtime, not the plugin, owns the call (Pattern 1).
- **Keying the idempotency value by `workflowId` alone:** Collapses all runs into one dedup bucket forever (D-06's explicit anti-pattern) — must be fresh per click.
- **Introducing a second hardcoded allowed-`durableAction.kind` list that duplicates `ACTION_KINDS`:** D-03 explicitly forbids a second list that can drift; see Common Pitfalls for the concrete mechanism to avoid this.
- **Treating the coarse `action.invoke` capability check as sufficient authorization:** It is a no-op pass for any authenticated company user (see `capabilities/index.ts` — falls in the same case group as `page.edit`/`record.read`). The REAL gate is the per-`(tenant, action_kind)` grant row, checked fresh on every call, never cached.
- **Treating a resolved `actionsApi.invoke()` promise as proof of success:** `actions.service.ts` resolves normally (HTTP 201) with `invocation.status: 'failed'` for most business-logic failures inside a handler (only a `501` error rethrows as a rejection) — the caller MUST branch on `detail.invocation.status`, not assume `await` succeeding means the action succeeded.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| HTTP client for the actions domain | A bespoke fetch wrapper inside the component | `actionsApi` in a new `actions.api.ts`, built on the shared `apiFetch`/`ApiError` from `@vectra/api-client` | Every other domain does this; inventing a parallel fetch helper duplicates auth-header/401-redirect logic already centralized in `client.ts` |
| Idempotency-key generation | A custom counter, timestamp string, or `Date.now()`-based key (as `automations/page.tsx`'s `makeRunKey` actually still does — see Common Pitfalls) | `crypto.randomUUID()` | Native, collision-proof, and already what the server generates as its own fallback (`randomUUID()` import in both `actions.service.ts` and `workflows.service.ts`) |
| Manifest structural validation | A second bespoke validator for `durableAction` | Extend the existing `validateManifest()` in `manifest.ts` with one more check | `validateManifest` is already the single gate every manifest (hand-authored, AI-authored, marketplace-installed) passes through before reaching renderers/sandbox — a parallel validator would create exactly the kind of second-path drift D-02/D-03 warn against |
| Action-kind vocabulary enforcement | A new Zod schema hand-copied from `dto/actions.dto.ts` | Import/derive the restriction from the same source of truth conceptually documented by `ACTION_KINDS`, but scoped narrower per D-01 (see Common Pitfalls #1 for the concrete mechanism, since the frontend cannot literally import server-side `actions.types.ts`) | Prevents the exact drift D-03 calls out |

**Key insight:** This phase's entire job is composition of already-shipped pieces (sandbox, runtime, `[domain].api.ts` pattern, action domain) — the risk is not "what do we build" but "do we accidentally build a second, slightly-different copy of something that already exists (a second toast system, a second idempotency scheme, a second allowed-kinds list)."

## Common Pitfalls

### Pitfall 1: Frontend allowed-`durableAction.kind` list silently drifts from the backend's real (non-501) handlers

**What goes wrong:** A future phase adds `action.record.update` to `ACTION_HANDLERS` (removing its 501 stub) but nobody remembers to update the frontend's separate hardcoded list, OR — the opposite and more likely failure for Phase 36 itself — the frontend list is copied from the full 4-member `ActionKind` union (`actions.types.ts`) instead of the 2 kinds that actually work today, silently allowing a manifest to declare `durableAction: { kind: 'action.record.update' }` which will always 501 at runtime.

**Why it happens:** The frontend has no compile-time visibility into `apps/api/src/domains/actions/actions.types.ts` (different app, different `tsconfig`, no shared package boundary crosses this). It's tempting to just hardcode `ACTION_KINDS` verbatim on the frontend, forgetting 2 of the 4 are 501 stubs.

**How to avoid:** Define the frontend's allowed-kinds Zod enum as an explicitly-scoped, explicitly-commented subset (`['action.notification.create', 'action.workflow.run'] as const`), with a code comment cross-referencing `actions.handlers.ts::ACTION_HANDLERS` as the source of truth and instructing future phases to update both places in lockstep — this is the same "documented, not automatically enforced" tradeoff the backend itself already accepted for its own 3-places-in-lockstep vocabulary duplication (Phase 35's WR-05, `35-VERIFICATION.md`). A cross-repo shared-constants package is out of scope for this phase. **Planning update:** the plan set additionally adds an automated text-parsing drift test (`actionKindsDrift.test.ts`, Plan 36-01 Task 3) that reads `actions.handlers.ts` and asserts it matches `manifest.ts`'s `IMPLEMENTED_DURABLE_ACTION_KINDS`, converting this from "documented, not enforced" into "documented AND enforced."

**Warning signs:** A manifest passes `validateManifest()` but every invocation of its `durableAction` 501s — check the kind against `actions.handlers.ts::ACTION_HANDLERS` directly.

### Pitfall 2: No default grant exists — the "Run Workflow" proof-of-concept will 403 out of the box

**What goes wrong:** `030_actions.sql` creates `installed_action_grants` with zero seed rows. `actionsService.invoke` calls `actionsRepository.findGrant(tenantId, actionKind)` on every single invocation and throws a 403 if no row exists (`actions.service.ts:44-47`). There is no migration, seed script, or UI in Phase 35 OR Phase 36 that creates a grant automatically. A developer or verifier who wires everything correctly will still see every invocation of the new "Run Workflow" button 403 until a `workspace.admin` user calls `POST /api/v1/actions/grants` with `{ action_kind: 'action.workflow.run' }` for the test tenant.

**Why it happens:** Grant creation is explicitly a Phase 37+ concern (per-plugin capability confirmation at install time, PLG-04) — Phase 36 correctly has no authoring/install UI, but that also means it has no grant-creation UI either, and the two are easy to conflate as "not needed yet."

**How to avoid:** Plan an explicit manual/checkpoint step (mirroring Phase 35's own D-04 manual verification) to create the grant via a direct API call (curl/Postman, `workspace.admin`-authenticated) against the test tenant before attempting the end-to-end success-criterion-#3 proof. This is not a code change — it is a setup precondition that must be documented in the plan's verification steps, not silently assumed.

**Warning signs:** Every invocation returns 403 with message `No capability grant for action kind: action.workflow.run` even though the request shape, auth token, and coarse capability are all correct.

### Pitfall 3: Target workflow must already be `active` with exactly one `action.notification.create` node

**What goes wrong:** `workflowsService.manualRun` (called internally by the `action.workflow.run` handler) enforces `workflow.status === 'active'` (400 otherwise) and `assertMvpGraph` requiring exactly one `action.notification.create` node in the graph. If the "Run Workflow" proof-of-concept plugin's configured `workflow_id` points at a draft/paused workflow, or one with a different graph shape, the invocation will fail with a 400 that surfaces through `actions.service.ts`'s catch-and-record-failure path (not a 501, not a 403 — a distinct failure mode D-13's message-mapping needs to also handle gracefully, e.g. a generic "Workflow could not run" fallback for unmapped 400s). **Planning update:** confirmed against the real shipped `actions.service.ts` — this catch-and-record-failure path resolves the outer `invoke()` promise normally with `invocation.status: 'failed'` and HTTP 201; it does NOT reject. The plan's `runAction()` wiring must check `invocation.status` explicitly rather than relying on a `catch` block for this failure mode (see Pattern 1's updated call-site example above).

**Why it happens:** The Workflow MVP (`workflows` domain) is deliberately narrow (single-node-kind graphs only) — this is pre-existing, documented behavior, not something Phase 36 changes.

**How to avoid:** The plan's verification/setup steps must include creating (or confirming the existence of) a real, published/active workflow with a notification-action node in the test tenant, and configuring the example plugin's `workflow_id` settings field to point at it.

**Warning signs:** Invocation returns 400 with `Workflow must be active before manual run` or `Workflow MVP requires a notification action` — surfaced as a resolved `invocation.status: 'failed'` response, not a rejected request.

### Pitfall 4: `automations/page.tsx`'s existing idempotency pattern is not actually collision-proof — don't copy it verbatim

**What goes wrong:** The existing precedent (`makeRunKey`, line 23-25) generates `manual-${workflowId}-${Date.now()}` — a millisecond-resolution timestamp key. Two rapid double-clicks within the same millisecond (theoretically possible, especially on fast test automation or programmatic re-triggers) would collide. The disable-guard (`disabled={... || runningId === workflow.id}`, line 182) is what actually prevents double-execution in practice today, not the key's uniqueness.

**Why it happens:** This pattern predates the idempotency-key hardening focus of Phase 35/36; it was "good enough" for a human clicking a button once.

**How to avoid:** Phase 36 should use `crypto.randomUUID()` instead of `Date.now()`-based keys (D-05 already specifies this), which removes the collision risk entirely rather than relying solely on the disable-guard. Treat the disable-guard as defense-in-depth, not the sole protection — matching this phase's own success criterion wording ("idempotency key is scoped to the actual user interaction").

**Warning signs:** None visible in normal manual testing — this is a theoretical/automated-testing-only gap in the precedent pattern, worth fixing forward rather than replicating.

### Pitfall 5: Two distinct idempotency keys exist in the `action.workflow.run` request shape — decide deliberately how they relate

**What goes wrong:** The outer `POST /actions/invoke` envelope has its own top-level `idempotency_key` (used for `action_invocations`' own dedup). Separately, `ActionWorkflowRunInputSchema` (the per-kind `input` schema for `action.workflow.run` specifically) has its OWN optional nested `idempotency_key`, which is what actually gets passed through to `workflowsService.manualRun`'s dedup (`actions.handlers.ts:58-63`, `dto/actions.dto.ts:15-18`, code comment: "distinct from the outer envelope's idempotency_key"). If the runtime only sets the outer key and omits the inner one, `manualRun` will generate its OWN random fallback key server-side — meaning a retried/duplicate outer-envelope call (deduped at the `action_invocations` layer) still only protects the `action_invocations` row, not necessarily the underlying `workflow_runs` row, if the outer dedup somehow didn't catch it first (it will, in practice, since the outer check runs first and short-circuits before the handler executes — but this is worth verifying explicitly, not assuming).

**Why it happens:** Two independently-designed idempotency layers (Phase 35's `action_invocations` dedup, pre-existing `workflow_runs` dedup) were composed without a single, obviously-correct answer for whether they should share one key.

**How to avoid:** The simplest, safest choice: generate ONE fresh `crypto.randomUUID()` per click and pass the SAME value as both the outer envelope's `idempotency_key` AND (only for `action.workflow.run`) the inner `input.idempotency_key`. This makes both dedup layers agree on the same "this exact click" identity, and costs nothing extra. Document this as a locked implementation choice in the plan rather than leaving it ambiguous.

**Warning signs:** If the two keys are generated independently (e.g., two separate `randomUUID()` calls), a retried request could theoretically produce two different `workflow_runs`-layer keys on "the same click" if a client-side retry ever gets added later — not a Phase 36 bug today, but a foot-gun for whoever adds retry logic next.

## Code Examples

### The "Run Workflow" proof-of-concept plugin manifest (new, per D-04/D-10/D-11)

```typescript
// Source: pattern mirrors apps/workspaces/src/lib/miniProgram/plugins/examples.ts's
// existing EXAMPLE_PLUGINS shape (dedupe/wordCount/rowCountCallout), extended with
// the new durableAction field. Settings field for workflow_id is an ordinary
// settingsSchema 'text' field — no new FieldSpecType needed.
const runWorkflow: PluginBlockManifest = {
  id: 'vectra.runworkflow',
  version: '1.0.0',
  title: 'Run Workflow',
  description: 'Triggers a real saved automation via the actions domain and reports the resulting run.',
  icon: 'Zap',
  group: 'output',
  origin: 'builtin',
  settingsSchema: [
    { key: 'workflowId', label: 'Workflow ID', type: 'text', placeholder: 'Paste a saved, active workflow ID' },
  ],
  uiSchema: [
    { node: 'text', text: 'Runs the configured workflow when clicked.', variant: 'muted' },
    { node: 'button', label: 'Run Workflow', action: 'run' },
  ],
  logic: {
    kind: 'action',
    // Pure, sandboxed: no network access here. Just passes through so the
    // runtime has a defined post-sandbox step; vars.__triggered can be used
    // by uiSchema text if desired.
    source: 'return { vars: { __triggered: true } };',
  },
  durableAction: {
    kind: 'action.workflow.run',
    configFrom: { workflow_id: 'config.workflowId' },
  },
};

export const EXAMPLE_PLUGINS: PluginBlockManifest[] = [dedupe, wordCount, rowCountCallout, runWorkflow];
```

### Closed-vocabulary validation addition to `validateManifest()`

```typescript
// Source: apps/workspaces/src/lib/miniProgram/plugins/manifest.ts (extend existing function)
// Kept as a plain Set (not a zod import) to match this file's existing dependency-free style —
// dto/actions.dto.ts's z.enum(ACTION_KINDS) is the backend-side analog of this same idea.
// Exported so a drift test (actionKindsDrift.test.ts) can import it directly.
export const IMPLEMENTED_DURABLE_ACTION_KINDS = new Set(['action.notification.create', 'action.workflow.run']);
// ^ Cross-reference: must match apps/api/src/domains/actions/actions.handlers.ts::ACTION_HANDLERS'
// non-501 entries. Update both together (see Common Pitfalls #1); actionKindsDrift.test.ts enforces this.

// inside validateManifest(raw), after existing checks:
if (m.durableAction !== undefined) {
  if (typeof m.durableAction !== 'object' || m.durableAction === null) {
    errors.push('durableAction must be an object');
  } else {
    const da = m.durableAction as { kind?: unknown; configFrom?: unknown };
    if (typeof da.kind !== 'string' || !IMPLEMENTED_DURABLE_ACTION_KINDS.has(da.kind)) {
      errors.push(`durableAction.kind "${String(da.kind)}" is not an implemented action kind`);
    }
    if (typeof da.configFrom !== 'object' || da.configFrom === null) {
      errors.push('durableAction.configFrom must be an object');
    }
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|---------------|--------|
| Mini programs are purely local data-transform tools (file in → transform → display/export) | Mini programs can trigger real, durable, server-side side effects via a fixed, closed action vocabulary | Phase 36 (this phase), building on Phase 35's foundation (2026-07-21) | First time a mini-program interaction reaches a real backend mutation; establishes the descriptor-trust-boundary pattern future connector/AI-authored-plugin work reuses |

**Deprecated/outdated:** Nothing in this phase deprecates prior behavior — purely additive.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Reusing the exact same `crypto.randomUUID()` value for both the outer envelope `idempotency_key` and the inner `action.workflow.run` input's `idempotency_key` is safe and has no unintended side effect (e.g., no uniqueness constraint spans both keys together in a way that would reject a legitimate second click against a *different* action_kind reusing a UUID by coincidence — astronomically unlikely but not code-verified against every constraint) | Common Pitfalls #5 / Pattern 1 code example | Low — UUID collision risk is negligible; worst case is a very rare failed dedup that a fresh key on retry (D-07) resolves within one more click |
| A2 | No `origin: 'builtin'` plugin currently ships with a settingsSchema `text` field pointing at another domain's row ID (e.g., a workflow ID) — this is a genuinely new usage pattern for the example-plugin seed, but is structurally identical to existing `column`/`text` fields already supported by `FieldSpec` | Code Examples | Low — if wrong, the settings field still renders as a plain text input; worst case is a UX rough edge (no workflow picker/autocomplete), not a functional blocker |

**If this table is empty:** N/A — see entries above; both are low-risk implementation-detail assumptions, not product/security assumptions.

## Open Questions (RESOLVED)

1. **Should `durableAction.configFrom`'s mapped values come from `config` only, `vars` only, or both (merged, with sandbox-output `vars` taking precedence)?**
   - What we know: The pre-Phase-35 `ARCHITECTURE.md` draft says "maps sandbox vars/config -> action config keys" without specifying precedence; the sandbox call already returns `{ rows?, vars? }` which get merged into `rt.state.vars` via `rt.setVars()` before (or as part of) the durable-action call.
   - What's unclear: Exact merge order — should the just-returned sandbox `vars` output be visible to `configFrom` mapping, or only the pre-existing `rt.state.vars` snapshot taken before the sandbox call ran?
   - Recommendation: Merge sandbox-output `vars` on top of `rt.state.vars` before resolving `configFrom` (as shown in the Pattern 1 code example: `{ ...rt.state.vars, ...out.vars }`), since this lets a transform-then-act plugin compute a value and immediately feed it into the durable action in one click — matches the spirit of "the runtime, after the sandbox returns, makes the durable call" using the freshest available state.
   - **RESOLVED:** Implemented exactly as recommended in Plan 36-02 Task 2 (`const mergedVars = { ...rt.state.vars, ...(out.vars ?? {}) }`, passed as `buildActionInput`'s `ctx.vars`).

2. **Does the manual "create a grant" precondition (Pitfall 2) belong in this phase's plan as an execution task, or purely as a verification/checkpoint step?**
   - What we know: Phase 35's own D-04 end-to-end proof required an equivalent manual step (grant creation via the shipped `POST /grants` endpoint), performed directly by the operator, not automated.
   - What's unclear: Whether Phase 36's plan should include a small seed-data script/migration to auto-grant `action.workflow.run` + `action.notification.create` for convenience (speeding up future dev/testing), or strictly leave grant-creation manual per the existing precedent (since PLG-04's install-time grant-confirmation flow is explicitly a later phase's job).
   - Recommendation: Follow the existing precedent — treat it as a manual/checkpoint verification step, not a new migration, to avoid pre-empting Phase 37's PLG-04 grant-confirmation UX design.
   - **RESOLVED:** Implemented as a manual `checkpoint:human-action` task (Plan 36-03 Task 1), exactly per the recommendation — no seed migration was added.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js test runner (`node:test`) via `ts-node/register` | Backend unit tests (unaffected by this phase, but must stay green) | ✓ | Node 20+ (per `apps/api` `tsconfig`/scripts) | — |
| `npx tsx` (ad hoc, on-the-fly resolution — not a declared devDependency in any workspace `package.json`) | Running new frontend pure-function smoke tests the same way `treeFilters.test.ts`/`treeFindPath.test.ts` already do | ✓ (confirmed runnable: `npx --no-install tsx --version` → `tsx v4.23.1`, resolved from a hoisted/cached location despite no explicit `package.json` entry) | 4.23.1 (locally resolved) | If unavailable in a fresh clone/CI environment, `npm install` may need to fetch it fresh on first run — not a blocker today, but worth a Wave 0 sanity check rather than assuming it's always pre-cached |
| Docker / local Postgres+Redis stack | Only needed if re-verifying the *backend* `actions`/`workflows` behavior this phase depends on (no new migrations this phase) | Not verified in this research session (matches Phase 35's own experience — sandboxed shell could not reach Docker; operator ran the D-04 proof directly) | — | Manual verification by the human operator, same as Phase 35 D-04 |

**Missing dependencies with no fallback:** None identified.

**Missing dependencies with fallback:** `tsx`'s absence from any workspace's declared `devDependencies` — works today via ad hoc resolution but should not be assumed permanently stable; if Wave 0 finds it broken, `npm install -D tsx --workspace @vectra/workspaces` is the fix (already a transitive presence in `package-lock.json` at `^4.8.1`, so this would not introduce a new untrusted package).

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | No framework — plain `node:assert`-based smoke scripts run via `npx tsx`, matching `apps/workspaces/src/components/tree/treeFilters.test.ts` and `treeFindPath.test.ts` (the only existing frontend test precedent in this app; no jest/vitest config exists) |
| Config file | none — invoked directly, no `package.json` `test` script exists yet in `apps/workspaces` |
| Quick run command | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` (new file, to be created — mirrors `treeFilters.test.ts`'s pattern) |
| Full suite command | No aggregate frontend test command exists; each smoke file is run individually via `npx tsx <file>`. Backend regression: `npm --prefix apps/api test` (must stay green — Phase 36 makes zero backend changes, so this is a pure regression check, not new coverage) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| MPA-01 | `validateManifest()` rejects a manifest whose `durableAction.kind` is not in `IMPLEMENTED_DURABLE_ACTION_KINDS` (e.g., `action.record.update`) | unit | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` | ❌ Wave 0 |
| MPA-01 | `validateManifest()` accepts a manifest with a valid `durableAction: { kind: 'action.workflow.run', configFrom: {...} }` | unit | same file | ❌ Wave 0 |
| MPA-01 (D-03) | `manifest.ts`'s `IMPLEMENTED_DURABLE_ACTION_KINDS` stays in lockstep with the backend's actual non-stub `ACTION_HANDLERS` entries | unit (text-parsing drift check) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` (new, added in planning) | ❌ Wave 0 |
| MPA-01 | The sandbox (`sandbox.ts`) is untouched by this phase — existing `DENY` list / structured-clone round-trip behavior unchanged | regression (manual code diff check) | `git diff` on `sandbox.ts` shows no changes | N/A — enforced by code review, not a test |
| MPA-02 | `runAction()`'s durable-action call path generates a fresh idempotency key per invocation (not reused across two sequential calls) | unit (pure-function extraction recommended: extract key-generation/config-mapping logic out of the component into a testable pure function, e.g. `mapConfigFrom()`) | `npx tsx apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts` (new) | ❌ Wave 0 |
| MPA-02 | A resolved `actionsApi.invoke()` response with `invocation.status: 'failed'` (e.g. business-logic failure inside `ACTION_HANDLERS`, not a rejected promise) is treated as a failure by `runAction()`, never rendered as success | code review + manual proof (no component test framework exists; verified structurally via acceptance criteria in Plan 36-02 Task 2, and live via Plan 36-03 Task 3 step 7) | Manual: point the "Run Workflow" plugin at an invalid/draft workflow, click, confirm the inline error (not "Action completed") renders | N/A — manual by design, no Playwright/Cypress present in this repo |
| MPA-02 | A mini-program-triggered `action.workflow.run` invocation produces a real `workflow_runs` row (end-to-end proof) | manual (matches Phase 35's own D-04 precedent — no browser-automation test infra exists in this repo) | Manual: click the "Run Workflow" example plugin's button in a running dev environment against a real API+Postgres, with a pre-created grant and a pre-existing active workflow, then inspect the `workflow_runs` table directly via `psql` | N/A — manual by design, no Playwright/Cypress present in this repo |
| MPA-02 | Double-clicking the same control while the first invocation is in flight does not fire a second HTTP call (disable/loading guard) | manual (no React component test framework exists in `apps/workspaces`) | Manual: rapid double-click in dev tools with the Network tab open, confirm only one `POST /actions/invoke` request fires | N/A — manual by design |

### Sampling Rate
- **Per task commit:** `npx tsx apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` (and any new pure-function test files), plus `npm --prefix apps/api test` if any shared type is touched (should not be, since no backend files change)
- **Per wave merge:** All new smoke-test files run individually; backend full suite (`npm --prefix apps/api test`) confirmed still green as a pure regression check
- **Phase gate:** All new smoke tests pass; manual end-to-end proof (grant pre-created, active workflow pre-created) walked through and a real `workflow_runs` row confirmed via direct SQL, before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/manifest.test.ts` — new file, covers MPA-01's closed-vocabulary validation
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/actionKindsDrift.test.ts` — new file, added in planning, covers D-03's lockstep-enforcement requirement between `manifest.ts` and the backend's `ACTION_HANDLERS`
- [ ] `apps/workspaces/src/lib/miniProgram/plugins/durableAction.test.ts` (or similarly-named) — new file for the extracted `mapConfigFrom()`/idempotency-key-generation pure functions, covers MPA-02's key-freshness requirement at the unit level
- [ ] Framework install: none required (`tsx` already resolvable — see Environment Availability); if Wave 0 finds `npx tsx` unavailable in a fresh environment, run `npm install -D tsx --workspace @vectra/workspaces`
- [ ] Manual verification precondition: a `workspace.admin`-authenticated `POST /api/v1/actions/grants` call for `action_kind: 'action.workflow.run'` (and optionally `action.notification.create`) against the test tenant, plus a pre-existing `active` workflow with a single `action.notification.create` node, BEFORE attempting the end-to-end manual proof (Pitfalls #2 and #3)

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (indirect, unchanged) | Existing `authenticateToken` middleware already gates every `actions` route; this phase adds no new routes |
| V3 Session Management | no | No new session handling |
| V4 Access Control | yes — this phase's core concern is NOT re-implementing this, but correctly surfacing its failure modes | Two-layer backend check (coarse `action.invoke` + fine-grained per-tenant grant) is entirely pre-existing and untouched; Phase 36's job is to call it correctly and handle its 403 response with an honest, non-misleading message (D-13), never to add a second, weaker client-side authorization check that could be bypassed |
| V5 Input Validation | yes | `validateManifest()`'s new closed-enum check on `durableAction.kind` (client-side, defense-in-depth only — the REAL enforcement is server-side Zod `z.enum(ACTION_KINDS)` in `dto/actions.dto.ts`, already shipped and unchanged). Client-side validation here exists to give plugin authors fast, local feedback and to prevent a manifest with an invalid kind from ever reaching the runtime's call site — it is not itself a security boundary, since a malicious actor could bypass client validation entirely and call the real API directly, which is why the server-side gate (already shipped) remains the actual authority |
| V6 Cryptography | no | No credentials/secrets handled by this phase |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| A malicious/compromised plugin manifest declaring `durableAction.kind: 'action.record.update'` (a 501 stub today, but a real handler in a future phase) to probe for unimplemented-but-declared behavior | Information Disclosure / Elevation of Privilege (forward-looking) | Client-side `validateManifest()` rejects unknown/unimplemented kinds outright (this phase's D-02); server-side, `ACTION_INPUT_SCHEMAS`/`ACTION_HANDLERS` remain the authoritative gate regardless of what the client sends — a manifest bypassing client validation would still hit the real per-kind Zod schema + grant check server-side |
| A plugin's `logic.source` attempting to smuggle a network call disguised as a `durableAction`-adjacent side channel (e.g., encoding a URL in `vars` hoping some later code `fetch`es it) | Tampering / Elevation of Privilege | The runtime's `configFrom` mapping only ever produces plain string/primitive `input` fields matching the per-kind Zod schema (`ActionWorkflowRunInputSchema` expects `workflow_id: string`, not an arbitrary object) — there is no code path where sandbox-returned data is interpreted as executable instructions or a URL to fetch; it is purely mapped into a fixed-shape JSON payload validated server-side |
| Idempotency-key reuse/replay across different users or tenants to force a dedup collision and suppress a legitimate action | Repudiation / Denial of Service (minor) | `action_invocations`' UNIQUE constraint is `(tenant_id, action_kind, idempotency_key)` — already tenant-scoped server-side; a client-generated UUID collision across tenants is a non-issue since the constraint includes `tenant_id` |

## Sources

### Primary (HIGH confidence — direct repository reads)
- `apps/api/src/domains/actions/actions.routes.ts`, `actions.service.ts`, `actions.types.ts`, `actions.controller.ts`, `actions.handlers.ts`, `dto/actions.dto.ts` — the real, shipped Phase 35 backend surface
- `database/migrations/030_actions.sql` — confirms no seed grant rows exist
- `apps/api/src/core/capabilities/index.ts` — confirms `action.invoke`'s coarse-gate case-group behavior
- `apps/api/src/domains/workflows/workflows.service.ts` (`manualRun`, lines 95-135) — confirms the `active` status + single-notification-node MVP constraint and the internal `assertCapability(ctx, 'workflow.run')` call
- `apps/api/src/core/errors/errorHandler.ts` — confirms the `{ error: message }` JSON envelope shape
- `.planning/phases/35-action-capability-foundation/35-VERIFICATION.md` — confirms CR-01 (non-blocking for this phase) and the shipped 15/16-verified state
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts`, `sandbox.ts`, `registry.ts`, `examples.ts` — the real, shipped frontend plugin system
- `apps/workspaces/src/components/miniProgram/DynamicBlockView.tsx` — the real `runAction()`/merge-back seam
- `apps/workspaces/src/lib/miniProgram/runtime.tsx`, `blocks.ts` — confirms `RuntimeApi` shape (no dedicated durable-action merge-back method exists yet; `setVars` is the reuse point)
- `apps/workspaces/src/app/automations/page.tsx` — the existing (imperfect) idempotency-key + disable-guard precedent
- `apps/workspaces/src/lib/api/workflows.api.ts` — the `[domain].api.ts` pattern to mirror
- `packages/api-client/src/client.ts` — confirms `ApiError.status` availability for D-13's message-mapping
- Direct `Bash`/`Grep`/`Glob` searches confirming no shared toast component exists in `apps/workspaces` (only per-component local `fixed bottom-6 right-6` auto-dismissing divs, e.g. `TreeUndoToast.tsx`, `KanbanMigrationGate.tsx`) and no `actions.api.ts` file exists yet
- `.planning/config.json` — confirms `nyquist_validation: true`
- `apps/workspaces/package.json`, `apps/api/package.json`, root `package.json` — confirms no frontend test script/framework exists; backend uses `node --require ts-node/register --test`
- Direct shell check: `npx --no-install tsx --version` → `tsx v4.23.1` (confirms availability despite absence from any workspace's declared `devDependencies`)

### Secondary (MEDIUM confidence)
- `.planning/research/ARCHITECTURE.md` — used only for the still-valid frontend pattern (Pattern 1: sandbox purity, manifest shape intent); its backend-flow description is explicitly flagged stale throughout this document per the CONTEXT.md canonical-refs caveat

### Tertiary (LOW confidence)
- None — every claim above was verified against actual shipped source in this session.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; every reused piece confirmed present and version-pinned in the existing lockfile
- Architecture: HIGH — every pattern verified against actual shipped Phase 35 backend code and actual shipped frontend plugin/sandbox/runtime code, not inferred
- Pitfalls: HIGH — all 5 pitfalls are grounded in direct code reads (grant table emptiness, MVP graph constraint, dual idempotency keys, existing precedent's weak key generation, vocabulary-drift risk), not speculation

**Research date:** 2026-07-21
**Valid until:** 30 days (stable, no fast-moving external dependency; re-verify if Phase 37 (Plugin Persistence) lands first and changes `pluginRegistry`'s shape before Phase 36 executes)
