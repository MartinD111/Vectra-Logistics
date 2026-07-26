# Phase 38: AI-Authored Draft Plugins - Context

**Gathered:** 2026-07-26
**Status:** Ready for planning

<domain>
## Phase Boundary

A user describes a plugin block in free text; the AI (via the existing `ai.service.ts` completion proxy) generates a `PluginBlockManifest`, which is validated through the exact same `validateManifest()` path a human-authored manifest uses (no AI-only bypass, and the AI can only reference `ActionKind`s already in `IMPLEMENTED_DURABLE_ACTION_KINDS`). On success, the user previews the result, can regenerate or edit the suggested plugin id, then explicitly saves — which persists a new immutable `plugin_versions` row (`origin: 'ai'`, version `1.0.0`) and installs it company-local/unpublished, with any declared `durableAction` grants intentionally left unconfirmed (zero grants) until a human explicitly grants them. Requirements: AIP-01, AIP-02, AIP-03.

This phase adds the first-ever "author a brand-new plugin version" path — Phase 37 only shipped install/upgrade/uninstall of pre-existing (seeded) plugin versions; there was no way to create a new `plugin_versions` row before this phase.

Out of scope (build on top of this phase, not in it): promoting an AI-authored plugin into the cross-company marketplace submission flow (Phase 39 — AIP-02 only requires that promotion doesn't need a second validation gate, not that the promotion UI exists here); self-validation retry loop feeding validator errors back to the model (DEF-02, deferred to v2); any dry-run/preview of side-effecting actions (DEF-03, deferred to v2).

</domain>

<decisions>
## Implementation Decisions

### Authoring Entry Point & Input
- **D-01:** Entry point placement (new button in the plugin palette vs. a standalone "AI Plugin Builder" page) is Claude's discretion during planning — pick whichever is least disruptive to the existing palette/builder UI.
- **D-02:** Input is a single freeform text description only — no structured hint fields (group picker, action-needed checkbox, etc.) in v1. The AI infers title, group, settingsSchema, uiSchema, and logic from the description alone.
- **D-03:** The generation prompt includes the current mini-program's known dataset column names as extra context (not just the raw user text), so AI-generated `FieldSpec`s of type `'column'` are more likely to be immediately usable. No other program state is passed.
- **D-04:** Generation reuses the existing `POST /api/v1/ai/complete` proxy (with `json: true`) rather than adding a new dedicated AI endpoint — the plugin-authoring system prompt (manifest schema + instructions) is built by the caller and sent as the `system`/`prompt` fields of that existing call. Matches reuse-over-rebuild.

### Validation Failure Handling
- **D-05:** When the AI's output fails `validateManifest()`, show the specific validator error list to the user (not raw JSON, not a generic message) and let them manually retry — no automatic retry-with-errors-fed-back-to-the-model loop (that's DEF-02, explicitly v2).
- **D-06:** No cap on retries per draft in one sitting — each "generate" click is an independent, unthrottled AI call, mirroring Phase 36's fresh-idempotency-key-per-click philosophy (no new rate-limit concept to design this phase).
- **D-07:** A JSON-parse failure (the AI's response isn't even valid JSON, before `validateManifest()` can run) is folded into the same failure path as a schema-validation failure — one unified error-handling branch, not a separate "malformed response" case.

### Capability Consent for AI-Authored Actions (AIP-03)
- **D-08:** The AI IS allowed to author a manifest with a `durableAction` binding (from the same closed `IMPLEMENTED_DURABLE_ACTION_KINDS` vocabulary as a human author) — this is not excluded from v1. The plugin's declared action kinds are recorded normally on the `plugin_versions` row; only the *grant* is withheld.
- **D-09:** Reconciling this with Phase 37's install-time equality check (`confirmed_action_kinds` must exactly match `declared_action_kinds`, enforced in `plugins.service.ts::install()`): add an explicit AI-origin exception — when `origin === 'ai'`, the install (or the new authoring transaction, per D-11) forces `confirmed_action_kinds = []` regardless of what the manifest declares, bypassing the equality check that still applies unchanged to `company`/`marketplace`/`builtin` origins. This is the one deliberate divergence from Phase 37's grant model, scoped narrowly to `origin: 'ai'`.
- **D-10:** A new "grant capabilities" action is added on an existing plugin install — a small new endpoint/UI affordance that lets a human later confirm and write the grants for an AI plugin's already-declared-but-ungranted action kinds, without bumping `pinned_version` (the existing "upgrade with changed action set" re-confirmation flow doesn't apply here since there's no version change). This is new, in-scope surface for this phase, not deferred.

### Plugin Identity & Iteration (PLG-02 continuity)
- **D-11:** Generation produces an in-memory preview only — nothing is written to `plugin_versions`/`plugin_installs` until the user explicitly clicks Save. "Regenerate" re-runs the AI call and replaces the preview; "Discard" abandons it with zero persisted state. This directly motivates keeping the authoring flow as its own transaction/endpoint rather than routing through the existing `POST /:id/install` endpoint (see D-09/Claude's Discretion).
- **D-12:** The AI suggests a plugin id, but the preview step lets the user review/edit it before Save — not silently auto-generated and hidden.
- **D-13:** A newly-saved AI plugin always starts at version `1.0.0` (first version for that id), matching PLG-02's immutable-per-version model. If the (possibly user-edited) id collides with an existing `plugin_id` visible to that company (per the same `publisher_company_id IS NULL OR = tenant` visibility rule `listVisiblePlugins` already uses), Claude auto-appends/increments a disambiguating suffix rather than blocking Save with an error.

### Claude's Discretion
- Exact UI placement of the authoring entry point (D-01).
- Whether the new "author + save" flow is implemented as one new transactional service method (creating both the `plugin_versions` row and an ungranted `plugin_installs` row together) or as a "create version" step followed by a call into the existing `install()` with the AI-origin exception (D-09) — research/planning should pick based on which keeps the check-then-act transaction boundary tightest, following the same single-connection-transaction pattern Phase 37 already established in `plugins.service.ts`.
- Exact wording/shape of the new "grant capabilities" endpoint and its route placement under `/api/v1/plugins/installs/:id/...` (D-10) — should reuse `replaceInstallGrants()` from `plugins.repository.ts` rather than inventing new grant-writing SQL.
- Exact system prompt content/structure for AI manifest generation, and how strictly to constrain the model's JSON output (e.g. via `AiCompleteSchema`'s `json: true` mode) — a planning/research concern, not a product decision.
- Auto-generated id/suffix scheme for both the initial AI suggestion and the collision-disambiguation case (D-12/D-13).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone & Requirements
- `.planning/PROJECT.md` — v7.0 milestone goal, Platform Vision framing
- `.planning/REQUIREMENTS.md` §"AI-Authored Plugins (AIP)" — AIP-01/02/03 full requirement text; also the "Out of Scope" table's "AI emitting arbitrary JS / new UI primitives / DOM / network" anti-feature (the fixed `FieldSpec`/`UiNode`/`PluginLogic` vocabulary is non-negotiable) and DEF-02/DEF-03 (deferred self-validation retry loop and dry-run preview)
- `.planning/ROADMAP.md` §"Phase 38: AI-Authored Draft Plugins" — goal, dependency on Phase 37, and the 2 success criteria this phase must satisfy

### Phase 37 (plugin registry & install — the model this phase extends with an AI-origin exception)
- `.planning/phases/37-backend-plugin-registry-install/37-CONTEXT.md` — D-01 through D-09; especially D-03 (per-install grant scoping) and D-04 (install requires explicit capability confirmation matching declared set) — this is the exact rule D-09 above carves a narrow, origin-scoped exception into
- `apps/api/src/domains/plugins/plugins.service.ts` — the shipped `install()`/`upgrade()`/`uninstall()`/`listInstalls()` methods; `install()`'s `actionSetsEqual(declared, confirmed)` check (~lines 49-56) is exactly what D-09's AI-origin exception must special-case
- `apps/api/src/domains/plugins/plugins.repository.ts` — `insertInstall()`, `replaceInstallGrants()`, `listVisiblePlugins()` (the cross-tenant-visibility query pattern for id-collision checks per D-13); no `insertVersion`/`createVersion` method exists yet — this phase adds the first one
- `apps/api/src/domains/plugins/plugins.types.ts` — `PluginVersionRow`, `PluginInstallRow`, `PluginOrigin` (`'builtin' | 'company' | 'ai' | 'marketplace'` already includes `'ai'`)
- `apps/api/src/domains/plugins/dto/plugins.dto.ts` — `InstallPluginSchema`/`UpgradePluginInstallSchema` Zod pattern to mirror for the new "author" and "grant capabilities" DTOs
- `apps/api/src/domains/plugins/plugins.routes.ts` — route-ordering caveat already noted (`/installs`-prefixed literal routes before `/:id/...` wildcards) — the new "grant capabilities" route must follow the same ordering discipline
- `apps/workspaces/src/lib/api/plugins.api.ts` — existing typed client (`install`/`upgrade`/`uninstall`/`listAvailable`/`listInstalls`); already has a comment noting `AvailablePlugin` "used by a future authoring UI... establishes the shape Plan 38/39 build on"

### Manifest & Validation (the shared path AI output must go through)
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` — `PluginBlockManifest`, `FieldSpec`/`UiNode`/`PluginLogic` closed vocabularies, `validateManifest()` (lines 116-155), and `IMPLEMENTED_DURABLE_ACTION_KINDS` (line 97) — the AI's `durableAction.kind` output must be restricted to this same set, exactly as a human author already is
- `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` — the frontend seam that hydrates from backend plugin installs (Phase 37 D-06); a newly-saved-and-installed AI plugin must appear here the same way any other install does

### AI Completion Proxy (the endpoint this phase's generation call reuses)
- `apps/api/src/domains/ai/ai.service.ts` — `complete()` method (~line 85), `AiCompleteSchema` (prompt/system/json/maxTokens), provider dispatch (OpenAI/Gemini/local); this phase calls into this exact method, not a new one
- `apps/api/src/domains/ai/ai.routes.ts` — `POST /complete` is available to any authenticated company user (not admin-gated) — the plugin-authoring caller reuses this same route
- `apps/api/src/domains/ai/dto/ai-complete.dto.ts` — `AiCompleteSchema` shape (`json: boolean` mode this phase should use to constrain the model's output format)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/api/src/domains/ai/ai.service.ts::complete()` — server-side LLM completion proxy (OpenAI/Gemini/local), already handles provider dispatch, API key decryption, and error normalization; the plugin-authoring flow builds a manifest-authoring system prompt and calls this unchanged.
- `apps/api/src/domains/plugins/plugins.repository.ts::replaceInstallGrants()` — existing grant-writing SQL (DELETE + re-INSERT into `installed_action_grants`), reusable as-is for the new "grant capabilities" action (D-10).
- `apps/api/src/domains/plugins/plugins.repository.ts::listVisiblePlugins()` — the `(publisher_company_id IS NULL OR = tenant)` visibility query; the id-collision check (D-13) should reuse this same visibility rule, not a bare `plugin_id` uniqueness check.
- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts::validateManifest()` — used unchanged, client-side, on the AI's generated output before any preview is shown (D-05).

### Established Patterns
- Domain layering: `[domain].controller.ts` → `.service.ts` → `.repository.ts` → `.types.ts` → `.routes.ts`, DTOs in `dto/` with Zod — the new "author" and "grant capabilities" operations extend the existing `plugins` domain rather than a new one.
- Single-connection transaction pattern (`db.connect()` → `BEGIN`/`COMMIT`/`ROLLBACK` on one `PoolClient`) already used by `install()`/`upgrade()`/`uninstall()` in `plugins.service.ts` — the new author-and-install operation should follow this exactly (create `plugin_versions` row + ungranted `plugin_installs` row + zero grants, atomically).
- `[domain].api.ts` thin `apiFetch<T>()` client pattern (`plugins.api.ts`, `actions.api.ts`) — a new `pluginsApi.generate()`/`pluginsApi.save()`/`pluginsApi.grantCapabilities()` should mirror this shape.

### Integration Points
- Backend: `plugins` domain gains a new "author" operation (new `plugin_versions` INSERT + ungranted `plugin_installs` INSERT in one transaction, D-11) and a new "grant capabilities" operation (writes grants for an existing ungranted install via `replaceInstallGrants()`, D-10); both need new DTOs alongside the existing `InstallPluginSchema`/`UpgradePluginInstallSchema`.
- Backend: the authoring flow's prompt-building calls the existing `aiService.complete()` — likely from a new controller action in the `plugins` domain (or a thin pass-through), not a change to the `ai` domain itself.
- Frontend: new preview/generate/save UI (placement per D-01) calls `POST /api/v1/ai/complete` (or a `plugins`-domain wrapper around it) to generate, runs the existing `validateManifest()` client-side on the result, then calls the new save endpoint; `registry.ts` picks up the newly-installed plugin the same way it already does for any other install (Phase 37 D-06).

</code_context>

<specifics>
## Specific Ideas

No visual/UI references. The user's shaping concerns were structural and security-focused: (1) reuse the existing AI completion proxy rather than building new AI plumbing; (2) AI-authored plugins can declare durable actions but must never be auto-granted — grants are a separate, explicit, later human step; (3) nothing gets persisted until an explicit Save after a preview, so a bad generation costs nothing; (4) plugin identity should be user-reviewable, not a hidden auto-generated string; (5) id collisions should be handled gracefully (auto-suffix) rather than blocking the user.

</specifics>

<deferred>
## Deferred Ideas

None beyond what REQUIREMENTS.md already places in v2 (DEF-02 self-validation retry loop, DEF-03 dry-run preview) — discussion stayed within phase scope.

### Reviewed Todos (not folded)
None — no todos matched Phase 38 (`gsd-sdk query todo.match-phase 38` returned 0 matches).

</deferred>

---

*Phase: 38-AI-Authored Draft Plugins*
*Context gathered: 2026-07-26*
