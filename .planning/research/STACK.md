# Stack Research

**Domain:** Durable action execution + backend plugin registry/marketplace + safe third-party/AI code execution + generic connector lifecycle (Vectra v7.0, Mini Program v3 & Connector Lifecycle)
**Researched:** 2026-07-20
**Confidence:** HIGH (verified against npm registry publish metadata + Context7 for the two genuinely new dependencies; reuse recommendations are HIGH confidence because they read directly from the existing codebase)

This is a **delta-only** stack report for a mature platform (v1–v6 shipped). The core stack (TS 5.3 strict, Express 4.18, Next 14/React 18, PostgreSQL 15 no-ORM, Redis 7, BullMQ 5.76, Socket.io 4.7, Zod 4.3.6, xlsx 0.18.5) is fixed and NOT re-evaluated here. The question this file answers: **what, if anything, needs to be added** to build the four v7 capabilities, and where the existing stack already covers the need.

## Headline Finding

Three of the four v7 capabilities need **zero new npm dependencies** — they are new tables + new application logic on top of infrastructure that already exists (`event_outbox`, `workflows`/`workflow_runs`, BullMQ queues/workers, Socket.io rooms, Zod, `secretBox` AES-256-GCM envelope encryption, the manual OAuth pattern already proven in `outlook.service.ts`). Only **safe server-side execution of third-party/AI-authored plugin logic** requires a new dependency, because the existing plugin sandbox (`apps/workspaces/src/lib/miniProgram/plugins/sandbox.ts`) is a **browser** Web Worker — it does not exist, and cannot run, inside the Node.js API process where durable actions/workflow steps actually execute.

## Recommended Stack

### Core Technologies (new dependencies)

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| `quickjs-emscripten` | 0.32.0 | Server-side (Node) sandbox for running untrusted plugin/action logic (marketplace + AI-authored) inside the BullMQ worker/API process | Pure-WASM QuickJS engine — no native compilation, no node-gyp, no Node-version floor. Ships `setMemoryLimit`, `setMaxStackSize`, and `setInterruptHandler`/`shouldInterruptAfterDeadline` for a hard CPU-time kill, mirroring the existing browser sandbox's "hardened, no DOM/network, timeout-killed" philosophy exactly — but server-side. Confirmed via Context7 (`/justjake/quickjs-emscripten`, source reputation "High") and npm registry (published 2026-02-16, `engines: {node: ">=16.0.0"}`, so it runs unmodified on the current `node:18-alpine` API image). |
| `semver` | 7.8.5 | Correct version comparison/range resolution for company-scoped plugin **version-pin** and marketplace "install latest compatible" logic | The same library npm itself uses for version resolution. Naive string comparison of version numbers is a real bug (`"2.10.0" > "2.9.0"` is false as strings). Tiny, zero-risk, extremely mature; verified current on npm (updated within the last two weeks as of this research). |

### What is Reused, Not Added (call-outs)

| v7 Need | Reuse This Existing Piece | Why NOT a new dependency |
|---------|---------------------------|--------------------------|
| Durable action execution invoked from mini programs | `event_outbox` (026), `workflows`/`workflow_runs`/`workflow_run_steps` (027), BullMQ (`getQueue`/`Worker` in `core/queue`, pattern in `workers/eventOutbox.worker.ts`), Socket.io `core/realtime/bus.ts` | This is exactly the spine v5 built for durable execution. An "action" is a new node kind in the existing `WorkflowGraphV1`/`workflow_run_steps` model, dispatched by a new BullMQ worker that follows the identical shape as `eventOutbox.worker.ts`. No new job-queue, no new realtime transport. |
| Orchestrating a multi-step action/workflow run | BullMQ `FlowProducer` (already included in `bullmq` 5.76.0, just unused so far) | BullMQ ships parent/child job graphs out of the box — do not add a separate DAG/orchestration library (e.g. Temporal, Airflow-style tooling) for this; it would duplicate the `workflow_runs`/`workflow_run_steps` model already persisted in Postgres. |
| Backend-persisted, versioned, company-scoped plugin registry | PostgreSQL (new `NNN_plugin_registry.sql` migration: `plugin_manifests`, `plugin_versions`, `company_plugin_installs`), Zod 4.3.6 | `apps/workspaces/.../plugins/manifest.ts` already hand-rolls structural validation (`validateManifest`). Express the same rules as a Zod schema at the API boundary (`dto/plugin-manifest.dto.ts`) — this is applying an existing dependency to a new schema, not adding one. Postgres JSONB (already the storage pattern for `graph` in `workflows`, `payload` in `event_outbox`) stores the manifest; no document DB needed. |
| Marketplace publish + review/approval gate | `core/capabilities` (`CapabilityName`, `assertCapability`), new `status` column (`draft \| pending_review \| approved \| rejected`) following the same enum-as-TEXT+CHECK convention as `workflows.status`/`event_outbox.status` | Matches the project's existing status-machine SQL convention exactly (see `027_workflows.sql`). Add `marketplace.publish`/`marketplace.review` to the `CapabilityName` union rather than inventing a separate permissions system. |
| AI authors new plugin manifests | `apps/api/src/domains/ai/ai.service.ts` (Gemini via `@google/generative-ai`, OpenAI via `axios`, local-endpoint dispatch), the trust-boundary parser pattern already proven in `generator.ts` (`extractJsonObject` + rebuild-from-registry-defaults, never trust model output directly) | The existing NL program generator is the template: extend the same "generate → validate via `validateManifest`/new Zod DTO → present as editable draft, never auto-install" flow to emit a `PluginBlockManifest` instead of a `MiniProgramConfig`. No new AI SDK, no new prompt-orchestration framework (e.g. LangChain) — the project's AI usage is deliberately thin/support-only per the AI Constraint, and a second orchestration layer would fight that. |
| Connector OAuth (authorize/token/refresh) | Node's built-in `fetch`, `URLSearchParams`, `jsonwebtoken` 9.0.3 for signed OAuth `state`, `secretBox.ts` (AES-256-GCM) for at-rest token storage | `outlook.service.ts` already implements a complete, correct OAuth2 authorization-code flow by hand (build authorize URL → redirect → exchange code via `fetch` → store encrypted). Generalize this into a per-connector config object (authorize URL template, token URL, scopes, client id/secret env names) driving one generic `ConnectorOAuthService`, instead of adopting a generic OAuth client library (`simple-oauth2`, `openid-client`, `passport`). Do NOT add one of these — they add an abstraction layer around a flow the codebase already implements correctly and minimally, and most add strategy/passport-style ceremony this codebase doesn't otherwise use. |
| Connector health checks | BullMQ repeatable jobs, same pattern as `scheduleEventOutboxDispatch()` (30s repeat, `jobId` dedupe, `removeOnComplete`/`removeOnFail`); `axios`/`fetch` for the actual ping | No new scheduler (e.g. `node-cron`, `agenda`) — BullMQ's `repeat` option already covers interval jobs and is already running in this exact process. |
| Webhook connectors (Samsara/Geotab today; generalize + new connector) | Node's built-in `crypto.createHmac`/`crypto.timingSafeEqual` (already used in `webhook.service.ts`) | HMAC signature verification is already hand-rolled correctly with the standard library — no need for a webhook-infra package (e.g. `svix`) for this milestone's scope. |
| Connector credential storage | `core/crypto/secretBox.ts` (`encryptSecret`/`decryptSecret`, AES-256-GCM envelope) | Already the project-wide pattern for `company_ai_config` and `integrations` API keys — reuse the same envelope shape for connector tokens/refresh tokens; do not add a secrets-manager client (Vault, AWS Secrets Manager) — out of scope for the on-prem-friendly, single-Postgres-of-record architecture. |

### Supporting Libraries (new, narrow scope)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `quickjs-emscripten` | 0.32.0 | Server-side plugin/action logic execution | Any time an action or plugin `logic.source` (transform/action JS) must run outside a browser tab — i.e., inside a BullMQ worker as part of a durable action/workflow step, a scheduled trigger, or a webhook-triggered run. Not needed for the existing browser-only builder/player path — that keeps using `sandbox.ts`. |
| `semver` | 7.8.5 | Plugin version-pin/range resolution | Resolving "install latest compatible version" or validating a company's pinned version still exists in `plugin_versions` before a run. Not needed for simple manifest `version: string` storage/display. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Existing Jest/test setup (`*.service.test.ts` convention already in `workflows`, `outlook`, `webhook` domains) | Unit-test the new `actions` domain, connector OAuth generalization, and the QuickJS sandbox wrapper | Follow the existing co-located `*.service.test.ts` pattern (see `workflows.service.test.ts`, `outlook.service.test.ts`) — no new test framework. |
| `docker buildx` multi-platform build (infra, not npm) | Only relevant if/when `isolated-vm` is adopted later (see Alternatives) | Native addons need a per-architecture prebuild step in CI; irrelevant for the `quickjs-emscripten` recommendation, which ships prebuilt WASM and needs no compiler in the image. |

## Installation

```bash
# Core (new, both used only in apps/api)
npm install quickjs-emscripten@0.32.0 --workspace @vectra/api
npm install semver@7.8.5 --workspace @vectra/api
npm install -D @types/semver@latest --workspace @vectra/api

# Everything else needed for v7 (BullMQ FlowProducer, Zod DTOs, secretBox,
# jsonwebtoken, axios/fetch, Socket.io) is already a dependency — no install.
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|--------------------------|
| `quickjs-emscripten` (WASM sandbox) for server-side plugin execution | `isolated-vm` (real V8 isolate — the direct successor to the now-deprecated `vm2`) | Use `isolated-vm` instead if/when the API's Node runtime is deliberately bumped past 18 **and** the team needs materially higher execution throughput/lower per-call overhead than an interpreted WASM engine gives (e.g. plugin actions become a high-frequency, latency-sensitive path in a later milestone). Verified: `isolated-vm@6.1.2` requires Node `>=22`, and the newest `7.0.0` requires Node `>=26`; the API's current Docker base is `node:18-alpine` (see `apps/api/Dockerfile`), so `isolated-vm` cannot be adopted without a Node runtime bump first. `isolated-vm@5.0.4` is the last line supporting Node `>=18` if the team ever wants it without a runtime bump, but that line is no longer receiving the latest hardening work landing in 6.x/7.x. |
| BullMQ `FlowProducer` + existing `workflow_run_steps` table for multi-step action orchestration | A dedicated workflow-orchestration engine (Temporal, Inngest, Trigger.dev) | Only if action graphs grow far more complex than the current MVP (branching, long-running human-in-the-loop waits measured in days, cross-service sagas). At v7's scope (single actions invoked from mini programs, feeding the same `workflow_runs`/steps model already shipped), adopting a new orchestration engine would duplicate v5's foundation-first investment for no proportional benefit. |
| Generalized hand-rolled OAuth (existing `outlook.service.ts` pattern, parametrized) | `openid-client` / `simple-oauth2` | Use a library only if a future connector requires full OIDC (ID token validation, JWKS rotation, discovery documents) rather than plain OAuth2 authorization-code + refresh — Outlook/Entra and most REST-API connectors (webhooks, telematics-style providers) don't need that. If a genuinely OIDC-shaped connector shows up, revisit; don't pre-add the abstraction for connectors that don't need it. |
| PostgreSQL JSONB for plugin manifests/versions (matches `workflows.graph`, `event_outbox.payload`) | A document store (MongoDB) or a schema registry service (e.g. Confluent-style) | Not justified — the project has one system of record (Postgres, no ORM) by explicit constraint, and JSONB + Zod already carries this exact shape of data (`workflows.graph`) today. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|--------------|
| `vm2` | Deprecated by its own maintainers in 2023; a wave of critical sandbox-escape CVEs continued through 2026 (e.g. CVE-2026-26956, 12 flaws up to CVSS 10.0 patched in 3.11.2, a further 13-CVE wave in May 2026). The README itself now says it must not be used in production. | `quickjs-emscripten` (recommended) or `isolated-vm` (if Node runtime is bumped). |
| Node's built-in `vm` module for untrusted code | Explicitly **not** a security boundary — documented sandbox escapes exist against it; it shares the host's global object graph unless meticulously firewalled, and even then researchers keep finding bypasses. Fine for the codebase's own trusted code (none currently needed), never for third-party/AI-authored plugin logic. | `quickjs-emscripten` for anything crossing the third-party/AI trust boundary. |
| A new generic OAuth/OIDC client library for the connector lifecycle | The codebase already has a correct, minimal, hand-rolled OAuth2 flow (`outlook.service.ts`) that matches project conventions (no framework ceremony, explicit fetch calls, JWT-signed `state`). Adding `passport`/`simple-oauth2`/`openid-client` now duplicates working code and adds a strategy-plugin abstraction the rest of the codebase doesn't use. | Generalize the existing pattern into a per-connector config + one shared `ConnectorOAuthService`. |
| A new job-queue/scheduler library (Bull v3, Agenda, node-cron, Temporal) for actions or health checks | BullMQ 5.76.0 is already the queue in production (matching engine, event-outbox dispatch, email, telematics workers) and already supports repeatable jobs and job-flow graphs. | `getQueue()`/`Worker` (existing `core/queue`) + BullMQ `FlowProducer`. |
| A document database or schema-registry service for plugin manifests | No-ORM, single-Postgres-of-record is a hard project constraint; JSONB + Zod already does this job for `workflows.graph`. | New `NNN_plugin_registry.sql` migration, JSONB manifest column, Zod DTO. |

## Stack Patterns by Variant

**If staying on the current `node:18-alpine` API image for v7 (lowest-risk path):**
- Use `quickjs-emscripten` for server-side plugin/action execution.
- Do not attempt `isolated-vm` — the actively-maintained lines (6.x, 7.x) require Node `>=22`/`>=26` and will not install/build against Node 18.
- Because: avoids coupling the v7 milestone to an unrelated infra migration (Node runtime bump across on-prem installer + all three frontend apps' shared images).

**If the team decides to bump the API's Node baseline as part of (or just before) v7:**
- Bump to `node:22-alpine` (Maintenance LTS, EOL April 2027) rather than `node:24`/`node:26` — safer for native-addon ecosystem maturity if `isolated-vm` is later adopted, and rather than staying on 18, which reached end-of-life April 30 2025 and receives no security patches at all. This is an independent housekeeping item, not a v7 blocker, but it directly gates whether `isolated-vm` is ever a live option.
- Then `isolated-vm@6.1.2` becomes viable for server-side sandboxing, at the cost of adding a native-addon build step (python3/make/g++ or a prebuild) to the API Dockerfile and to any on-prem multi-arch image builds.

**If action logic needs to call out to real connectors (HTTP) from inside the sandbox:**
- Do NOT expose `fetch`/network from inside the QuickJS context to plugin code. Keep the existing trust model: sandboxed code is pure transform/decision logic; any actual side-effecting I/O (send email, call a connector, write a record) happens in trusted Vectra code **after** the sandbox returns a decision/payload, exactly mirroring how the browser sandbox already strips `fetch`/`XMLHttpRequest`/`WebSocket` (see `SANDBOX_WORKER_SOURCE`'s `DENY` list). This is a design constraint, not a dependency choice, but it determines the sandbox wrapper's API shape (`run(source, input) -> output`, no host callbacks passed in).

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|------------------|-------|
| `quickjs-emscripten@0.32.0` | Node `>=16` (works unmodified on current `node:18-alpine`), any OS/arch (pure WASM, no native build) | Confirmed via npm `engines` field and Context7 docs; no Dockerfile changes required. |
| `isolated-vm@6.1.2` | Node `>=22` only | Will fail to install/build on the current `node:18-alpine` API image. Do not add until the Node runtime is bumped. |
| `isolated-vm@7.0.0` | Node `>=26` only | Even further from the current runtime; not viable near-term. |
| `isolated-vm@5.0.4` | Node `>=18` | Only line compatible with the current runtime, but is behind the actively-maintained 6.x/7.x hardening work — treat as a stopgap only, not the target. |
| `semver@7.8.5` | Any Node the project already supports | No native code, no constraints. |
| `bullmq@5.76.0` `FlowProducer` | Already in use (`bullmq` is a current direct dependency) | No version change needed — this is an unused-so-far feature of an already-installed package. |

## Sources

- Context7 `/justjake/quickjs-emscripten` — verified `setMemoryLimit`, `setMaxStackSize`, `setInterruptHandler`/`shouldInterruptAfterDeadline` API for CPU/memory-bounded untrusted execution. HIGH confidence.
- npm registry (`npm view`) — `quickjs-emscripten` 0.32.0 (published 2026-02-16, `engines: {node: ">=16.0.0"}`), `semver` 7.8.5 (updated within the last two weeks as of research date), `isolated-vm` version/engines history (3.x → 7.0.0, engines climbing from `>=16` to `>=22` to `>=26` across the 5.x/6.x/7.x lines). HIGH confidence.
- WebSearch, cross-checked against multiple independent sources (Endor Labs, TheHackerNews, Qualys ThreatPROTECT, SentinelOne, Snyk) — `vm2` deprecation (2023) and the 2026 CVE wave (CVE-2026-22709, CVE-2026-26956, a 13-CVE May 2026 disclosure). MEDIUM-HIGH confidence (multiple independent security-vendor sources agree; not a single-source claim).
- WebSearch (endoflife.date, HeroDevs, Node.js official EOL page) — Node.js 18 end-of-life April 30 2025 (no more security patches); Node 22 in Maintenance LTS (EOL April 2027); Node 24 Active LTS (EOL April 2028); Node 26 released May 2026, entering LTS October 2026. MEDIUM-HIGH confidence (multiple sources agree, cross-referenced with Node.js's own EOL page).
- Direct codebase inspection (HIGH confidence, no external verification needed): `apps/api/Dockerfile` (`FROM node:18-alpine`), `database/migrations/026_event_outbox.sql`, `027_workflows.sql`, `apps/api/src/domains/workflows/workflows.service.ts`, `apps/api/src/core/queue/index.ts`, `apps/api/src/workers/eventOutbox.worker.ts`, `apps/api/src/domains/outlook/outlook.service.ts`, `apps/api/src/domains/integrations/webhook.service.ts`, `apps/api/src/core/crypto/secretBox.ts`, `apps/api/src/core/capabilities/index.ts`, `apps/workspaces/src/lib/miniProgram/plugins/{sandbox,manifest,registry}.ts`, `apps/workspaces/src/lib/miniProgram/generator.ts`.

---
*Stack research for: Mini Program v3 & Connector Lifecycle (Vectra Platform v7.0)*
*Researched: 2026-07-20*
