# Feature Research

**Domain:** Extension/plugin marketplace + iPaaS connector lifecycle, applied to Vectra's Mini Program v3 & Connector Lifecycle milestone (v7.0)
**Researched:** 2026-07-20
**Confidence:** MEDIUM-HIGH (patterns cross-verified across VS Code, Slack, Zapier, GitHub Actions, Workato, Make.com official docs; Vectra-specific dependency mapping is HIGH confidence — grounded directly in existing code)

## Context: What Already Exists in Vectra (do not re-propose)

Grounded by reading the actual codebase before researching external patterns:

- `apps/workspaces/src/lib/miniProgram/plugins/manifest.ts` — `PluginBlockManifest` with a **fixed** vocabulary (`FieldSpec` settings schema, `UiNode` render tree, `PluginLogic` transform/action) and a structural `validateManifest()` gate. Plugins (human, AI, or marketplace) can never introduce new UI primitives — only Vectra's own code can extend the vocabulary. This is the single most important existing constraint and every new v7 feature below must preserve it.
- `apps/workspaces/src/lib/miniProgram/plugins/registry.ts` — **in-memory, process-wide** registry (`Map<string, PluginBlockManifest>`), seeded from `EXAMPLE_PLUGINS`. Comment in the file itself already flags "Company-scoped persistence... is Phase K — this module is the single seam." v7 replaces this seam; do not rebuild the validation/vocabulary layer, only the persistence/install layer around it.
- `apps/workspaces/src/lib/miniProgram/plugins/sandbox.ts` — hardened Web Worker, denies `fetch`/`XMLHttpRequest`/`WebSocket`/storage/etc., hard timeout, structured-clone-only I/O. This is the browser-side execution sandbox for plugin `logic.source`. It already has an `origin?: 'builtin' | 'company' | 'ai' | 'marketplace'` field on the manifest, unused today — v7 is where that field becomes load-bearing.
- `apps/api/src/domains/workflows/` — persisted `WorkflowRow`/`WorkflowRunRow`/`WorkflowRunStepRow` with idempotency key, correlation id, step logs, retry/attempts (v5, shipped). This is the durable execution spine mini programs must invoke into instead of only running browser-sandboxed transforms.
- `apps/api/src/domains/integrations/` — hardcoded `IntegrationProvider = 'samsara' | 'geotab' | 'webfleet' | 'wialon' | 'transporeon' | 'alpega'` union, `ApiCredentialRow` with `credentials_json` encrypted via `secretBox` (AES-256-GCM envelope: `EncryptedEnvelope { iv, tag, ciphertext }`). Outlook sync + inbound webhooks are separate hardcoded paths, not part of this table. v7's connector registry generalizes this shape — reuse the existing envelope/encryption convention, don't reinvent it.
- `actions` domain — referenced in `PROJECT.md` and `AGENT-WORKSTREAMS.md` as **not yet built** ("the empty `actions` domain"). This is the explicit v7 prerequisite gating everything else ("App Store/package catalog... Requires enforced action/capability boundary first").

## Feature Landscape

Organized into the five categories the downstream roadmap needs: **Actions/Enforcement**, **Plugin Persistence & Install**, **Marketplace & Review**, **AI Authoring**, **Connector Lifecycle**.

---

### Category 1: Actions / Capability Enforcement

The prerequisite category. Comparable patterns: Zapier's declarative `perform(z, bundle)` action definitions with typed input/output fields; Workato connector SDK `actions` blocks (`execute`, `input_fields`, `output_fields`); GitHub Actions' `permissions:` block scoping `GITHUB_TOKEN`; OAuth scopes as the general capability-declaration pattern.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Declared action catalog: typed action definitions (id, input schema, output schema) registered server-side, not ad-hoc calls | Every durable-action platform (Zapier, Workato, GitHub Actions) requires actions to be declared before they're invocable — this is what makes an action auditable and gateable | MEDIUM | Maps to the currently-empty `actions` domain; reuses Zod DTO patterns already used elsewhere in the API |
| Capability/permission check before execution (an action runs only if the caller — a mini program install, a workflow, a connector — has been granted that specific action) | Direct analogue of OAuth scopes / GitHub Actions `permissions:`; without this, "invoke real actions" just reopens the exact ambient-authority problem the milestone exists to close | MEDIUM-HIGH | Depends on `RequestContext`/capability pattern already established in the `folders` domain (v5/v6) — reuse, don't invent a second model |
| Idempotent execution wired to `event_outbox` + `workflows` (dedup key, retry/attempts, step logs) | Table stakes for any "real" (non-browser-only) action — matches what `workflow_runs`/`workflow_run_steps` already do | LOW (mostly wiring) | v5's `WorkflowRunRow.idempotency_key`, `attempts`, `WorkflowRunStepRow` already exist; mini-program-invoked actions should produce the same row shapes |
| Audit log of every action invocation (who/what triggered it, action id, status, redacted inputs/outputs) | Universal expectation once actions have real side effects — Workato's Activity Audit Log, Slack's app activity logs, GitHub Actions run logs all do this | LOW | Vectra already has `recordEvent()`/`activity_events` — reuse |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|--------------------|------------|-------|
| Per-install capability allowlist (a mini program install can only call the specific actions its manifest/install grant lists — not "every registered action") | Most iPaaS platforms grant the whole connector/app broad access once authorized; a per-install allowlist is stricter and matches Vectra's stated core value of hard, non-optional enforcement | MEDIUM | Ties directly into Category 2 (install records) — the capability grant should live on the install row, not the plugin definition |
| Dry-run/preview mode for side-effecting actions before committing | Reduces risk of "AI-authored program silently does something real" — not common in Zapier/Workato (which assume the human already trusts the connector) | MEDIUM-HIGH | High value given the AI-authoring pillar; can be deferred past MVP if scope-constrained |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|------------------|-------------|
| Ambient/global capability grant — any mini program can call any registered action once actions exist | Feels simpler to ship; "we already validate the manifest, why gate again?" | Re-opens exactly the gap `PROJECT.md` flags ("package installation must not grant undeclared powers"); one compromised or careless AI-authored plugin gets full action access | Explicit per-install capability grant list, shown to the installer and re-confirmed on version update if the action set changed |
| Fully dynamic, AI-selectable action set at runtime with no static declaration ("let the AI pick whatever action fits") | Feels more flexible / "smarter" | This is close to the ungoverned tool-selection problem that contributed to OpenAI deprecating the original ChatGPT Plugins model in favor of the more constrained GPT Actions/manifest approach | Fixed, versioned action vocabulary per manifest; AI can only reference actions already in the declared catalog, never invent new ones |

---

### Category 2: Plugin Persistence & Install (backend registry, company-scoped install + version pin)

Comparable patterns: VS Code extension installs (per-machine/workspace, marketplace-installed extensions auto-update by default, VSIX-installed do not); npm/GitHub Actions version pinning; Slack per-workspace app install with an OAuth scope consent screen; Figma "private/team" vs "community" plugins.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Company-scoped install/uninstall (a plugin is opt-in per tenant, not globally active for everyone once it exists) | Matches Slack's per-workspace install and VS Code's per-user/workspace install model — nobody expects marketplace existence to equal automatic activation | MEDIUM | Needs a new `plugin_installs` (or similarly named) table: `company_id`, `plugin_id`, `version`, `installed_by`, `installed_at`, capability grant snapshot |
| Version pin at install time, no silent breaking auto-update | VS Code defaults to auto-update for marketplace extensions, but that's tolerable because a misbehaving editor extension is low-stakes. Vectra plugins can trigger durable actions with real business effects (assign a load, send an email) — same risk class as a GitHub Actions supply-chain concern, not a code-editor extension | LOW-MEDIUM | Default should be "pinned to the version installed until the company explicitly upgrades" |
| Persisted install record enabling audit (which company has which plugin+version, since when) | Direct requirement for any compliance/audit conversation and for the capability-grant model in Category 1 | LOW | Straightforward CRUD + migration |
| Backward-compatible manifest versioning — old installs keep running the pinned version's sandboxed logic until the admin upgrades | Mirrors GitHub Actions' major-version-tag convention and VS Code's `engines.vscode` gating | MEDIUM | Requires storing the full manifest snapshot per version, not just a pointer to "latest" |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|--------------------|------------|-------|
| Capability grant shown and re-confirmed at install (and re-confirmed again if an update changes the declared action set) | Slack-style OAuth-scope consent screen, but scoped to Vectra's own action catalog — makes the "hard, visible" enforcement principle from `PROJECT.md`'s Core Value visible in the plugin UI too, not just the CRM semaphore | MEDIUM | Reuses Category 1's capability model; UI work is the main cost |
| "Update available" surfaced with a diff/changelog before the company opts in | Nice-to-have UX layer on top of pinning; lowers the friction of staying current without removing the safety of explicit opt-in | LOW-MEDIUM | Can ship after MVP |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|------------------|-------------|
| Silent auto-update to latest version (VS Code marketplace default behavior) | Feels convenient, "just keep everyone current" | Plugin logic can now trigger durable workflow actions with real side effects; a silent version bump could change what a mini program does without any review, undermining the whole capability-grant model | Explicit "update available" notification + manual re-approval, especially if the action/capability set changed between versions |
| Mutable "latest" version pointer that can be repointed to new code without a new immutable version record | Simpler data model at first glance | This is exactly the GitHub Actions tag-mutation supply-chain vulnerability class — in March 2025 the `tj-actions/changed-files` incident saw 350+ git tags repointed to a malicious commit, affecting 23,000+ repositories, because tags were mutable pointers rather than immutable version records | Every published version is an immutable row (content pinned at publish time); "latest" is a read-time computed pointer, never a place code can be silently swapped in-place |

---

### Category 3: Marketplace & Review (cross-company publish + approval/curation gate)

Comparable patterns: VS Code Marketplace (open publish + automated malware/policy scanning, largely no manual review, tolerable because worst case is a low-stakes editor extension); Slack App Directory (mandatory manual security review, least-privilege scope check, functional test, ongoing compliance obligations); Zapier App Directory (beta tier requires live Zaps + docs + support commitment, ~1 week review, then promotion to full public listing requires 10 published Zap templates and 50 active users); GitHub Marketplace / Chrome Web Store (automated scan + manual review for sensitive permission classes).

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Explicit submission flow — publishing across companies is a deliberate action, never automatic | Universal across every marketplace studied (VS Code, Slack, Zapier, Chrome Web Store) | LOW | UI + a `status: 'draft'\|'submitted'\|'approved'\|'rejected'` field on the plugin version row |
| Review gate before cross-company visibility | Slack (manual scope/security review), Zapier (manual ~1-week review), Chrome Web Store (automated + manual for sensitive perms) all require some gate; none of them auto-publish cross-tenant on save | MEDIUM-HIGH | Given Vectra plugins can invoke real actions, the review should specifically check the submitted manifest's declared action/capability list against what the sandboxed logic actually does — at minimum a manual reviewer checklist backed by the same `validateManifest()` structural check |
| Versioned publish — approval is per-version, not blanket | Directly follows from Category 2's immutable-version requirement; otherwise a company could push unreviewed code under an already-approved plugin id | LOW-MEDIUM | Shares the immutable-version-row model from Category 2 |
| Listing metadata (description, icon, category, example usage) for discoverability | Every marketplace studied requires this; without it a marketplace is unusable at more than a handful of entries | LOW | Straightforward |
| Reject/revoke path — a reviewer (or automated policy) can un-publish a version found to violate policy after the fact | Slack, Chrome Web Store, npm's security-advisory takedown all have this | LOW-MEDIUM | Revocation should not silently uninstall for companies who already installed it — surfaces as a flagged warning, consistent with the "visible, not silent" enforcement principle |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|--------------------|------------|-------|
| Trust/origin labeling surfaced to the installer (`builtin` / `company-private` / `ai-authored` / `marketplace-reviewed`) | The `origin` field already exists unused on `PluginBlockManifest` — turning it into a first-class, always-visible trust signal in the install UI is cheap and directly useful; most competitors (Zapier, Slack) don't surface "how was this built" this explicitly | LOW-MEDIUM | Mostly a UI/labeling task; the data model piece already exists |
| Vectra-native publisher identity (publisher = an existing `company_id` in Vectra's own tenant system) | Zapier requires domain-verified admin email; Slack requires organizational identity verification. Vectra already has a trusted, authenticated multi-tenant identity system — publisher verification is nearly free compared to competitors who must build/verify identity from scratch | LOW | Note as a genuine scoping advantage — do not add a parallel identity/verification system |
| Usage-gated promotion tiers (private → public, gated by real installs/usage, mirroring Zapier's 10-templates/50-users bar) | Reduces reviewer burden as marketplace volume grows | MEDIUM-HIGH | Likely too heavy for v7 MVP; flag as a v7.x/future addition once there's actually a marketplace with volume |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|------------------|-------------|
| Fully automated, no-human-in-the-loop approval for a plugin's first cross-company publish | VS Code's mostly-automated scanning model is attractive to copy for speed | VS Code's model is tolerable because the worst case is a misbehaving editor extension; Vectra plugins can invoke durable actions with real business effects (assign a load, send an email, write a record) — the blast radius is categorically different, closer to Slack's or Zapier's review bar than VS Code's | Automated structural/manifest validation gate (already exists via `validateManifest()`) as a first-pass filter, **plus** required human approval before the first version of any plugin goes cross-company. Automated-only re-review is acceptable for patch releases that don't change the declared action/capability set. |
| Open marketplace with anonymous/unverified publishers | Lowers friction for internal experimentation | Zapier and Slack both gate on verified organizational identity precisely because unverified publishers are the highest-risk vector for a review-gated ecosystem | Publisher identity = Vectra's existing authenticated `company_id`; no anonymous or external-only publishing in v7 |

---

### Category 4: AI Authoring

Comparable patterns: OpenAI Custom GPTs/Actions (fixed manifest describing capabilities, not free-form code that grants new primitives; GPTs are private-by-default and only shared/published as an explicit separate step); the general lesson from ChatGPT Plugins' 2023-era deprecation in favor of the more constrained GPTs/Actions manifest model (ungoverned, dynamically-selected tool access at scale proved hard to reason about and secure).

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| AI-generated manifests validate against the exact same schema/validator as human-authored manifests — no looser AI-only path | Non-negotiable given Vectra's own architecture comment: "Extending the vocabulary is a deliberate change to Vectra's own code — plugins cannot introduce new primitives" | LOW (already built) | `validateManifest()` already exists and is manifest-source-agnostic — just make sure the AI generator's output is piped through it, no bypass |
| AI-authored plugin installs company-local and unpublished by default | Directly matches Custom GPTs' private-by-default behavior and is explicit in the v7 milestone description itself | LOW | Set `status: 'draft'`/install-only, never auto-submit to Category 3's marketplace flow |
| Clear `origin: 'ai'` label visible everywhere the plugin appears (builder palette, install list) | Transparency is now a norm across AI-assisted builders — "AI-generated" badging is expected, not a differentiator | LOW | The `origin` field already exists in the manifest type |
| Human review/preview before the AI-authored logic is wired into any durable action invocation | Given Category 1 now lets mini programs trigger real actions, an AI-authored program's first real side-effecting call should require an explicit human confirmation step, not just "AI generated it, it validated, ship it" | MEDIUM | This is the AI-authoring equivalent of Category 1's dry-run differentiator — natural pairing |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|--------------------|------------|-------|
| Self-validation retry loop (generate → validate → on failure, feed the AI its own validation errors → retry) instead of surfacing raw schema errors to the end user | Most current AI-assisted no-code builders surface raw errors poorly; a retry loop reusing the existing `ManifestValidation.errors` array is a natural, cheap improvement given the validator already returns structured error strings | LOW-MEDIUM | Straightforward given `validateManifest()` already returns `{ ok, errors }` |
| "Promote to shared" path — an admin can take a proven, company-local AI-authored plugin and push it into Category 3's submission flow | Avoids building a second review/gate system for AI output; AI-authored plugins graduate through the exact same gate as human-authored ones | LOW | Reuses Category 3 entirely; no new gate needed |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|------------------|-------------|
| Letting the AI emit arbitrary JS with new UI primitives, DOM, or network access "for a quick win" | Feels like it would let the AI build richer tools faster | Collapses the entire sandboxing/vocabulary security model this milestone depends on — the manifest.ts file's own header comment exists specifically to rule this out | AI only ever emits manifests within the fixed `FieldSpec`/`UiNode`/`PluginLogic` vocabulary; extending that vocabulary is a manual Vectra code change, never an AI-generated one |
| Auto-granting an AI-authored plugin the same action/capability set as the requesting user ("the AI knows what I want, just let it do everything") | Feels helpful, reduces friction | Recreates the exact ungoverned-tool-access problem that pushed OpenAI toward the more constrained Actions/GPT manifest model instead of the original open-ended Plugins model | AI-authored plugins get a minimal default (no side-effecting actions) until a human explicitly grants specific actions — same consent affordance as a marketplace install |

---

### Category 5: Connector Lifecycle (install / auth / health / enable-disable / logs)

Comparable patterns: Workato Connector SDK (`connection` object declares auth type — `api_key`/`oauth2`/`multi` — a `base_uri`, and a `test` proc used as the health check); Zapier authentication schemes (API key, OAuth2, session, basic); Make.com connections + per-run "Scenario history" (timestamp, module, status: success/warning/error, duration); Workato's Activity Audit Log and "Get recipe health" endpoint.

#### Table Stakes

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Generic connection record: connector id, company-scoped, declared auth type (api_key / oauth2 / basic / webhook-signing-secret), encrypted credential blob | Universal shape across Workato, Zapier, Make; Vectra already has 80% of this in `ApiCredentialRow`/`EncryptedEnvelope` — needs generalizing beyond the hardcoded `IntegrationProvider` union | MEDIUM | Reuse `secretBox`/`EncryptedEnvelope` (`iv`/`tag`/`ciphertext`) — do not build a new encryption scheme |
| Enable/disable toggle per connection without deleting credentials | Table stakes across Make, Workato, Slack — pausing a connector (maintenance, billing issue) shouldn't force re-authentication when re-enabled | LOW | Simple status column + guard in the execution path |
| Health/status indicator (active / error / needs re-auth) with a "test connection" action | Workato's `test` proc, Zapier's "test trigger" step — every connector list UI studied surfaces this | MEDIUM | Should run as an on-demand check and (see below) a scheduled background job |
| Run/attempt log per connection (timestamp, outcome, error if failed) | Direct precedent: Make's Scenario History, Workato's Logging Service/Activity Audit Log | LOW | Reuses the `workflow_runs`/step-log pattern already shipped in v5 — don't build a second logging table shape |
| Transparent OAuth2 token refresh (never surfaced to the user as a manual step unless the refresh token itself is revoked) | Universal iPaaS expectation — every OAuth2-based connector platform studied refreshes silently in the background | MEDIUM | Standard refresh-before-expiry pattern; only surface "needs re-auth" when refresh itself fails |

#### Differentiators

| Feature | Value Proposition | Complexity | Notes |
|---------|--------------------|------------|-------|
| One generic connector lifecycle serving both "system" connectors (Outlook, webhooks, migrated) and third-party/marketplace connectors uniformly, instead of a special-cased path per provider | This is the milestone's explicit architectural goal — replacing the hardcoded `IntegrationProvider` union with a real registry is the point, not a nice-to-have | HIGH | The bulk of the connector-lifecycle engineering effort lives here |
| Connector-level capability declaration reusing Category 1's action/capability model (a connector declares which actions it can perform, gated the same way a plugin install is) | Avoids two parallel security models (one for plugins, one for connectors) — a real differentiator vs. iPaaS tools where connector trust and app-marketplace trust are separate systems | MEDIUM-HIGH | Directly depends on Category 1 existing first |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|------------------|-------------|
| Bespoke encryption or plaintext storage for a new connector's credentials | Feels faster to "just get the new connector working" | Vectra already has a working AES-256-GCM envelope (`secretBox`) and an `_enc` column convention; reinventing this per-connector is both wasted effort and a real security regression risk | Every connector reuses the existing envelope/encryption convention without exception |
| Silent, unattended OAuth re-authentication prompts that block a running workflow at execution time with no advance warning | Simplicity — "just fail and ask when it happens" | Make and Workato both proactively health-check ahead of run time specifically to avoid this failure mode; discovering a broken connector only when a customer-facing workflow fails mid-run is the worst-case UX | A scheduled/periodic health-check job (reusing the existing queue-worker pattern in `apps/api/src/workers/`) flags "needs re-auth" before any run is attempted, matching the "hard, visible" enforcement principle from the CRM semaphore |
| Mutable version/tag references for connector code, mirroring the anti-feature already flagged in Category 2 | Simpler at first | Same GitHub-Actions-tag-mutation risk class applies equally to connector code as to plugin code | Connectors are versioned immutably, sharing Category 2's pinning model rather than inventing a separate one |

## Feature Dependencies

```
Actions / Capability Enforcement
    └──requires──> event_outbox + workflows (v5, already shipped)

Plugin Persistence & Install
    └──requires──> Actions / Capability Enforcement
                       (per-install capability grants need a capability model to gate against)

Marketplace & Review
    └──requires──> Plugin Persistence & Install
                       (must have an installable, immutably-versioned artifact before you can
                        gate its cross-company publish)

AI Authoring
    └──requires──> Plugin Persistence & Install
                       (AI output must go through the same validate/install path as human-authored
                        manifests — it does NOT require Marketplace & Review, since AI-authored
                        plugins install company-local/unpublished by default)

Connector Lifecycle
    └──requires──> Actions / Capability Enforcement
                       (connector-declared actions are gated the same way plugin actions are)

Outlook + Webhooks Migration
    └──requires──> Connector Lifecycle (generic registry must exist before hardcoded paths retire)

New Connector (built end-to-end)
    └──requires──> Connector Lifecycle

Marketplace & Review ──enhances──> AI Authoring
    (optional "promote to shared" path reuses the review gate rather than building a second one)

Silent auto-update (anti-feature) ──conflicts──> Version pin / capability re-confirmation (table stakes)
Fully-automated review (anti-feature) ──conflicts──> Human-in-loop first-publish gate (table stakes)
```

### Dependency Notes

- **Plugin Persistence & Install requires Actions / Capability Enforcement:** the "company-scoped install" story only means something if an install also carries a capability grant to check against at execution time. Building install/persistence first without the capability model would ship a registry that can't actually enforce anything — the exact gap `PROJECT.md` calls out as blocking App Store work.
- **Marketplace & Review requires Plugin Persistence & Install:** you cannot gate the *publish* of an artifact that doesn't yet have an immutable, versioned, installable representation. Sequencing review before persistence would mean reviewing something that isn't the same thing a company later installs.
- **AI Authoring requires Plugin Persistence & Install but not Marketplace & Review:** AI-authored plugins are explicitly company-local/unpublished by default per the milestone description — they need the install/validate path, not the cross-company review gate. This lets AI Authoring and Marketplace & Review be built in parallel workstreams once Plugin Persistence & Install exists.
- **Connector Lifecycle requires Actions / Capability Enforcement:** the differentiator of "connectors declare capabilities gated the same way plugin actions are" only works once that capability model exists — otherwise Connector Lifecycle and Plugin Persistence & Install would independently reinvent two different security models, which is explicitly the anti-pattern to avoid per `AGENT-WORKSTREAMS.md` ("no parallel action systems").
- **Outlook + Webhooks Migration requires Connector Lifecycle:** the milestone explicitly frames this as migrating *onto* the new generic registry, not building it alongside a still-hardcoded path.

## MVP Definition

### Launch With (v7.0)

Minimum viable scope for this milestone — the concrete target list from `PROJECT.md`.

- [ ] Action/capability enforcement (the empty `actions` domain) with a declared, typed action catalog wired to `event_outbox`/`workflows` — unblocks everything else
- [ ] Mini programs invoke real durable actions/workflows instead of only running browser-sandboxed transforms
- [ ] Backend-persisted plugin registry replacing `registry.ts`, with company-scoped install and explicit version pin (no silent auto-update)
- [ ] Cross-company marketplace publish flow gated by a human-in-loop approval/curation review, per-version
- [ ] AI-authored plugin manifests, validated through the existing `validateManifest()` path, installed company-local/unpublished by default
- [ ] Generic connector registry + connection lifecycle (install / auth / health / enable-disable / logs)
- [ ] Outlook + webhooks migrated onto the new connector lifecycle, retiring the hardcoded `IntegrationProvider` paths
- [ ] One new connector built end-to-end through the new lifecycle, proving the seam

### Add After Validation (v7.x)

- [ ] "Update available" diff/changelog surfaced on plugin version bumps — trigger: companies start accumulating multiple installed plugins and manual version-checking becomes friction
- [ ] Self-validation retry loop for AI generation (feed validator errors back to the AI) — trigger: raw validation errors surfacing to end users in early usage prove confusing
- [ ] Dry-run/preview mode for side-effecting actions — trigger: AI-authored or marketplace plugins start getting installed against real production data and a "test before real effect" gap becomes visible
- [ ] Usage-gated promotion tiers for marketplace plugins (Zapier-style beta→public bar) — trigger: marketplace volume grows enough that manual review becomes a bottleneck

### Future Consideration (v2+/v8+)

- [ ] External/public marketplace beyond Vectra's own existing tenants (true third-party developers, not just other companies already on the platform) — defer: requires a whole new identity/verification/legal layer Vectra doesn't need yet, since v7's publisher identity is just an existing `company_id`
- [ ] Paid/revenue-share plugins — defer: no billing/monetization design exists yet for marketplace artifacts
- [ ] Content-hash/commit-level pinning UI (GitHub-Actions-SHA-pin equivalent) — defer: only becomes necessary if/when external, less-trusted publishers are allowed in; overkill while publishers are known tenants

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Actions/capability catalog + enforcement | HIGH | HIGH | P1 |
| Persisted, company-scoped plugin install + version pin | HIGH | MEDIUM | P1 |
| Human-in-loop marketplace review gate (first publish) | HIGH | MEDIUM | P1 |
| AI-authored manifest generation (company-local, unpublished) | HIGH | MEDIUM | P1 |
| Generic connector registry + auth/health/enable-disable/logs | HIGH | HIGH | P1 |
| Outlook + webhooks migration onto connector lifecycle | MEDIUM | MEDIUM | P1 |
| One new connector end-to-end | MEDIUM | MEDIUM | P1 |
| Per-install capability grant UI (Slack-style consent screen) | MEDIUM | MEDIUM | P2 |
| Origin/trust labeling in install UI (`builtin`/`company`/`ai`/`marketplace`) | MEDIUM | LOW | P2 |
| "Update available" diff/changelog | LOW-MEDIUM | LOW-MEDIUM | P2 |
| Self-validation AI retry loop | MEDIUM | LOW-MEDIUM | P2 |
| Dry-run/preview mode for actions | MEDIUM | MEDIUM-HIGH | P3 |
| Usage-gated marketplace promotion tiers | LOW | MEDIUM-HIGH | P3 |
| Public/external marketplace + paid plugins | LOW (now) | HIGH | P3 |

**Priority key:**
- P1: Must have for v7.0 launch
- P2: Should have, add when possible within v7.x
- P3: Nice to have, defer to future milestones

## Competitor Feature Analysis

| Feature | VS Code Marketplace | Slack App Directory | Zapier App Directory | GitHub Actions | Vectra's Planned Approach |
|---------|---------------------|----------------------|------------------------|-----------------|-----------------------------|
| Review gate | Mostly automated scan, rare manual review | Mandatory manual security/scope review | Manual review (~1 week), then usage-gated public promotion | Automated only (no cross-org publish gate; policy via `permissions:` at consumer side) | Automated structural validation (existing `validateManifest`) + required human approval for first cross-company publish per version |
| Version pinning | Auto-update by default for marketplace installs | N/A (apps aren't versioned the same way) | N/A (integrations aren't consumer-version-pinned) | Tag-based (`@v2`), vulnerable to tag mutation unless SHA-pinned | Immutable per-version rows, explicit pin at install, no silent auto-update |
| AI-authored extensions | Not a first-class concept | Not a first-class concept | Not a first-class concept | Not a first-class concept | First-class: AI output goes through the same validator, installs company-local/unpublished by default, origin-labeled |
| Connector auth/health | N/A | OAuth install + token, admin-visible app health | OAuth2/API key/session schemes, "test trigger" | N/A | Generic connection record (reusing existing `secretBox` envelope), scheduled health-check job, enable/disable without credential loss |
| Publisher identity | Individual/org accounts, lightly verified | Verified organizational identity for App Directory listing | Domain-verified admin email required | GitHub org/user identity | Existing authenticated `company_id` — cheaper than competitors since identity already exists |
| Capability/permission model | Extension `contributes`/`activationEvents`, not strictly enforced at runtime | OAuth scopes, least-privilege reviewed manually | Per-action input/output fields, authenticated per-integration | `permissions:` block scoping `GITHUB_TOKEN`, enforced by GitHub | Per-install capability allowlist gated by the new `actions` domain, shared model between plugins and connectors |

## Sources

- [Publishing Extensions | VS Code Extension API](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- [Extension Marketplace | VS Code Docs](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)
- [Integration publishing requirements | Zapier Docs](https://docs.zapier.com/platform/publish/integration-publishing-requirements)
- [App Approval Process by Zapier | Zapier Community](https://community.zapier.com/general-discussion-13/app-approval-process-by-zapier-8449)
- [Security recommendations for approving apps | Slack](https://slack.com/help/articles/360001670528-Security-recommendations-for-approving-apps)
- [App Directory review guide | Slack](https://api.slack.com/directory/app-review-guide)
- [App Directory app guidelines and requirements | Slack](https://api.slack.com/start/distributing/guidelines)
- [FAQ: Slack's Marketplace review process | Slack](https://slack.com/blog/developers/slack-marketplace-review-process)
- [SDK Reference - Authorization | Workato Docs](https://docs.workato.com/developing-connectors/sdk/sdk-reference/connection/authorization.html)
- [Understand the token lifecycle (exchange, refresh, revoke) | Okta Developer](https://developer.okta.com/docs/concepts/token-lifecycles/)
- [Scenario execution history | Make](https://www.make.com/en/help/scenarios/scenario-execution-history)
- [Workato API - Recipes | Workato Docs](https://docs.workato.com/workato-api/recipes.html)
- [Activity Audit Log - Reference | Workato Docs](https://docs.workato.com/features/activity-audit-log-reference.html)
- [Workato Logging Service: Audit and troubleshoot batch processes faster](https://www.workato.com/product-hub/workato-logging-service-troubleshoot-batch-processes/)
- [How GitHub Actions versioning system works | DevOps Journal](https://devopsjournal.io/blog/2022/10/19/How-GitHub-Actions-versioning-works)
- [Pinning GitHub Actions for Enhanced Security | StepSecurity](https://www.stepsecurity.io/blog/pinning-github-actions-for-enhanced-security-a-complete-guide)
- [Pin Your GitHub Actions to Protect Against Supply Chain Attacks | Christian Emmer](https://emmer.dev/blog/pin-your-github-actions-to-protect-against-mutability/)
- [GitHub Actions policy now supports blocking and SHA pinning actions | GitHub Changelog](https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/)
- [ChatGPT plugins | OpenAI](https://openai.com/index/chatgpt-plugins/)
- [Introducing GPTs | OpenAI](https://openai.com/index/introducing-gpts/)
- Codebase inspection: `apps/workspaces/src/lib/miniProgram/plugins/{manifest,registry,sandbox}.ts`, `apps/api/src/domains/workflows/workflows.types.ts`, `apps/api/src/domains/integrations/integrations.{types,service}.ts`, `.planning/PROJECT.md`, `.planning/AGENT-WORKSTREAMS.md`

---
*Feature research for: Mini Program v3 & Connector Lifecycle (Vectra Platform v7.0)*
*Researched: 2026-07-20*
