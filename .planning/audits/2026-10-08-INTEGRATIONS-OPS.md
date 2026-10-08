# Integrations, matching engine and production operations audit

Date: 2026-10-08. GSD context: root quick task `261008-bpf`, codebase mapping/production-roadmap reconciliation. Source evidence does not certify a provider or running production deployment.

## Assessment

The repository contains implementation far beyond an initial CRM milestone: Outlook/Gmail OAuth, durable events, hardware codecs, carrier ranking, waterfall, EDI, spot adapters, POD, production compose. Readiness is uneven. Two public telemetry paths have authentication bypasses; frontend public environment, uploaded files and installer secrets do not have a complete production deployment contract; queued marketplace scoring calls an absent endpoint/table. Mocked tests and historical GSD verification are insufficient release evidence.

Evidence: **verified-static** = route/call/schema inspected; **reproduced-local** = pure code exercised without live services; **provider-unverified** = vendor contract not exercised; **operational-gap** = no required deployment/drill evidence. P0 blocks secure release; P1 blocks relevant enabled flow; P2 reliability/product quality.

## Findings and acceptance

| ID | Severity / evidence | Scenario / impact | Source | Required result |
|---|---|---|---|---|
| IO-01 | P0 verified-static | Public connector webhooks require only any signature header when secret exists, none otherwise. Body determines tenant/load; unauthenticated caller can modify arrival/departure/delivery and emit operational events. | `apps/api/src/domains/connectors/connectors.routes.ts:20`; `webhooks/samsara.ts:13`; `webhooks/geotab.ts:5`; `webhooks/index.ts:36`, `:133` | One connection-bound cryptographic verifier derives tenant. Real HTTP tests reject invalid/missing header, altered body, wrong/revoked/disabled connection and replay. |
| IO-02 | P0 verified-static | Hardware ingress accepts existing company UUID as secret, including x-company-id/body companyId. ILIKE wildcard search of encrypted credentials is not authentication. Readings can be forged to update GPS/device mapping/geofence/compliance/ETA. | `apps/api/src/domains/fleet/telematics-ingress.controller.ts:16`, `:33`, `:63`; `telematics-ingress.routes.ts:19`; `telematics-ingress.service.ts:129` | High-entropy per-connection credential/hash or signed payload, exact verification, tenant/provider binding. UUID/%/revoked credential rejected. |
| IO-03 | P1 verified-static | Production compose passes NEXT_PUBLIC variables only at runtime; clean Docker builders do not receive them and env files are excluded. Browser API defaults to localhost:8080 and SSO/cross-app host config is absent from bundle. | `docker-compose.prod.yml:106`, `:111`, `:126`, `:131`, `:146`, `:151`; frontend Dockerfile builders; `.dockerignore`; `packages/api-client/src/client.ts:3` | Build-time variables or explicit runtime public-config mechanism; clean-image real-domain API/login/app-switch/logout/SSO smoke for all apps. |
| IO-04 | P1 verified-static | Documents/POD live inside API container; DB retains URLs after rebuild but bytes disappear. Company upload route assumes uploads directory on clean image. | `docker-compose.prod.yml:38` API lacks volume; `server.ts:102`; `domains/documents/documents.routes.ts:10`; `pod/pod.public.routes.ts:46` | Durable pilot volume/object storage, directory initialization and access/retention policy. Upload -> recreate -> restore -> read succeeds. |
| IO-05 | P1 verified-static | Compose requires JWT/encryption/deployment values before installer, while documented installer generates them then writes /repo/.env inside --rm container without mount. Keys vanish while admin/database remains. | `docker-compose.prod.yml:51`; `apps/api/src/scripts/install.ts:20`, `:285`, `:302`; `docs/DEPLOYMENT.md:109` | Bootstrap topology and persistent host/secret-store output. Empty-host install creates one admin and preserves keys across restart/upgrade/decryption. |
| IO-06 | P1 verified-static | assignShipment enqueues evaluate-assignment; started worker posts /api/predict missing in FastAPI. It then INSERTs assignment_scores absent from base/extensions/migrations. Scores never persist. | `marketplace/marketplace.service.ts:150`; `server.ts:146`; `workers/matchingJob.ts:60`, `:108`; `services/matching-engine/main.py:138`–`:213` | Typed worker/service/schema contract or disable unfinished scoring. Real queue -> engine -> SQL -> UI test with outage. |
| IO-07 | P1 verified-static | Exchange withdraw ignores adapter success:false/errors, marks all local postings withdrawn and returns success. Deleted config falls back mock; actual external offers can remain active. | `spot-market/spot-publishing.service.ts:279`, `:283`, `:292`, `:313` | Immutable posting provider/environment identity, acknowledge only real cancellations; failed/retry/reconcile states with durable retry. |
| IO-08 | P1 verified-static + provider-unverified | Non-mock Test Connection only waits and returns success for both exchange adapters. Status getter always published. saveConfig marks connected from credential shape. | `spot-market/adapters/timocom.adapter.ts:79`, `:84`, `:338`; `transporeon.adapter.ts:79`, `:84`, `:394`; `spot-market.service.ts:143` | Real probe/query or unavailable state; save means configured. Sandbox contract tests verify auth/scope/publication ID/status/cancel failures. |
| IO-09 | P1 verified-static | EDI waterfall generates/logs local 204 and reports offered with timer, no actual carrier transport. Email branch also accepts simulated/failed packet then stays offered. | `tendering/waterfall.service.ts:220`–`:292`; `edi/edi204.service.ts:284`; `tendering/dispatch-packet.service.ts:134` | Separate generation/delivery states; real communication or acknowledged manual handoff; timer starts after delivery acceptance; simulated is never sent. |
| IO-10 | P1 verified-static | Retrying inbound 204 creates load/stops/shipment again. No transaction or unique replay key; mid-import failure leaves partial data. | `edi/edi204.service.ts:344`, `:387`, `:417`, `:442`; `edi/edi.repository.ts:12`; `database/migrations/063_edi_transactions.sql:31` nonunique index | Transactional import and scoped sender/control/type replay uniqueness; interrupted import rolls back, duplicate import returns same load. |
| IO-11 | P1 reproduced-local | Missing capacity leg becomes 99,999 kg / 999 pallets / 999 m3; accepted 50,000 kg / 100 pallets / 300 m3 partial on missing route leg at zero detour. Dict-based API bypasses defined typed Route/Partial models. | `services/matching-engine/core/insertion.py:56`–`:67`; `main.py:90` | Reject incomplete/invalid capacity, nonfinite coordinates/dimensions and unordered/missing legs; real HTTP invalid-input cases. |
| IO-12 | P1 verified-static | Sync fetches since watermark then advances to completion time; email arriving between final fetch and write can be permanently skipped. Connected mailbox query/token accessor ignore enabled state. | `outlook/outlook.service.ts:238`, `:255`, `:295`; `outlook.repository.ts:34`; `outlook.service.ts:155` | Capture bounded sync window or delta cursor/overlap; respect disabled flag; concurrency/reconnect tests. |
| IO-13 | P2 verified-static | Calendar reads first 250 without nextLink. CRM mail sync is Sent Items only, not received correspondence; deletion/reconnect mailbox identity needs reconciliation. | `outlook/outlook.service.ts:179`, `:185`, `:246`; `outlook.repository.ts:58` | Chosen full-history contract, inbox/sent threads/contact rules, pagination/delta/deletion/reconnect/backfill. |
| IO-14 | P2 reproduced-local/model gap | Straight-line routing and 70 km/h ETA; zero-km insertion adds 60 minutes but zero cost. Bundler assumes 24 t / 33 pallets / 90 m3 ADR reefer; time windows/actual selected vehicle absent. | `core/scorer.py:4`; `core/cost.py:30`; `core/bundler.py:275`, `:309`; `main.py:90` | Explicit manual heuristic estimates; autonomous use needs road/vehicle/stop/time constraints and calibrated metrics. |
| IO-15 | P2 verified-static/ops gap | Health checks only DB/Redis without explicit deadline, queue/engine failure can still look healthy. No worker-handle retention/SIGTERM drain; queue URL loses username/DB; API/Python no non-root declaration. | `server.ts:106`, `:146`; `core/health/health.service.ts:31`; `core/queue/index.ts:13`; Dockerfiles | Bounded liveness/readiness, queue-age/failure alerts, graceful drain, selected Redis/runtime/access configuration tested. |

Short domain source references in table are relative to `apps/api/src/domains/`. IO-14 is model fidelity limitation, not proof every route is wrong. External exchange URL/auth/payload contracts remain unverified; no assertion they are valid or invalid from names alone.

## Telematics split and data truth

- `integrations/webhook.service.ts:37` securely verifies connection-scoped signatures/token and tenant, but GPS methods at 156/183 still log without fleet update/mapping. Securing one path did not secure duplicate paths.
- `connectors/webhooks/` changes statuses with IO-01, picks first pending/arrived stop without provider-geofence/replay binding; duplicate entry can advance another stop. It expects embedded stop objects while EDI uses stop IDs.
- Hardware ingress parses/stores but has IO-02. Service picks last received item as current reading without visible monotonic timestamp guard; old packets need explicit rejection/reconciliation.
- `workers/telematics.worker.ts:78`, `:102` fabricate random Ljubljana coordinates then persist sync times and proximity transitions at 216/220. **No startup/schedule caller found**: risk dormant today. REST location getter is active fixed-location stub (`integrations.service.ts:16`, `:23`). Do not enable polling worker unchanged.

Required unified path: verified ingress -> tenant/device mapping -> immutable reading -> monotonic current position -> replay-safe operational event. Simulated data must be capability-gated and visible; setup UI needs callback/secret, mapping, last real event, stale/error/reconnect state.

## Migrations and release state

- Runner is implemented: advisory lock, per-file transaction, filename ledger, contextual errors, excluded 017 seed (`scripts/migrate.ts:8`–`:48`). Old specs saying runner does not exist are obsolete.
- Inventory: 59 numbered SQL files, max 088; duplicate 081. Deterministic numeric-prefix/filename sort handles both; numbering collision is hygiene gap, not automatic execution failure.
- `087_tendering_edi_correlation.sql` follows 063 EDI / 082 tenders. Phase 93 artifacts still say 021. Existing 021 ledger will treat 087 as pending. Source guards appear rerunnable; historical upgrade/fresh schema must be tested, no live ledger inspected.
- `088_shipment_archive_and_settlements.sql` adds shipment archive and settlement tables with unique shipment indexes. Company IDs lack FK, amounts/shares lack domain bounds, tenant query indexes absent. Validate actual financial/tenant contract before use.
- Shipped migration filename changes need compatibility/checksum/ledger decision and upgrade fixture. GSD phase, SQL prefix and release semver are separate counters.
- API Dockerfile/compose correctly use root build context, but `docs/DEPLOYMENT.md:69` example uses ./apps/api and cannot satisfy root apps/packages COPY.
- `docs/specs/deployment/release-and-migrations.md` still says no runner/changelog/runtime version. Main doc claims health up instead of implementation ok, places telematics at gate prefix, describes obsolete plaintext token table. Rewrite against tested deployment.
- No CI directory/browser-e2e/scheduled backup automation/metrics topology found; external services may exist but unverified.
- Root dependency audit reports **32 advisories: 2 critical / 22 high / 8 moderate**; detailed captured root JSON is authoritative. Triage reachable deployed packages and remediate/retest; counts alone do not prove exploitability.

## Verification performed and limits

- Inspected route/call/schema chains, manifests, Docker/compose/ignore, deployment docs, existing tests. No credential values printed, live DB/provider mutations or source fixes performed.
- `python -m pytest -q -p no:cacheprovider`: **45 passed in 3.97s**, host Python 3.14.4. Shipped Python 3.11 HTTP contract remains untested.
- Pure-code reproduction: three-stop route with only one zero-capacity leg accepted 50,000 kg / 100 pallets / 300 m3 on missing leg: pickup_idx=dropoff_idx=1, detour 0 km. Zero-km insertion returned 0 cost, 60 minutes, rate 1.2.
- Existing 45 tests cover core algorithms, not matching worker HTTP path/table; passing tests do not contradict IO-06/11.
- Root owns API/frontend test/type/build and advisory capture evidence. Root reported localhost:3001 unavailable; no visual/UAT certification.
- Provider sandbox/real tenant consent/mail/hardware/exchange contracts, queue recovery and Docker install/upgrade/restore still require evidence.

## Production gates

| Gate | Evidence required |
|---|---|
| Secure public edges | Real HTTP negative tests for signature, tenant UUID, wildcard, wrong provider/tenant, disabled/revoked credential, replay/out-of-order; tenant derived only from verified identity. |
| Reproducible deployment | Clean lockfile images with intended browser API/SSO config; persisted installer secrets; chosen runtime alignment; bounded health; deploy docs match exercised commands. |
| Schema release | Fresh empty DB->all migrations->new tenant/admin; rerun no change; historical upgrade including old 021; archive/settlement exercised; backup/restore. |
| Durable operational records | POD/upload survive replacement; database + files + encryption keys restored together; tested recovery owner/RPO/RTO/retention. |
| Truthful provider state | Connected/published/sent/withdrawn cannot derive from shape/failure/simulation; durable idempotent retries, backlog/failure alerts, reconciliation visible. |
| Dispatcher loop | Intake/import->client/credit->assign route/vehicle/driver->real packet/manual handoff->tracking->mobile POD->archive/invoice; failure remains actionable. |
| Matching | Real worker/service/schema test in shipped Python; invalid capacity rejected; actual constraints or explicit manual-estimate mode. |
| Mail | Real Graph consent/revoke/reconnect/disable/concurrent-refresh/pagination/mail-during-sync; chosen inbound/outbound history contract. |
| Release safety | Blocking advisories triaged/remediated; tests/types/build and role browser-e2e on production-like topology; no P0/no P1 in enabled pilot. |

## Core pilot versus expansion

Core before first pilot: public-edge P0 fixes even when navigation hides feature; frontend/file durability; on-prem installer if supported (otherwise narrow first pilot to cloud explicitly); scoring contract if exposed (otherwise disable unfinished scoring); one existing backend credit authority; role-specific dispatcher/logistics/delivery end-to-end task flow; real/manual acknowledged communication; migration/restore/monitoring/release gates.

Select one real integration (Outlook or one telemetry provider) and complete authentication/status/recovery path. Functional manual tracking/handoff can support pilot when automation is gated. A catalog of mock-connected providers is not operational readiness.

Expansion after core acceptance: TIMOCOM/Transporeon vendor contracts with IO-07/08 before enabling spot; AS2/SFTP/VAN/partner acknowledgments with IO-09/10 before real EDI; road-aware optimizer/vehicle/time windows; broader telemetry/tachograph and mailbox automation. Every expansion needs real acceptance evidence.

Root reconciliation owns new phase numbering. Historical 93/94 artifacts are implementation history to preserve and reconcile, not permission to restart product at Phase 1 or proof of production-ready provider behavior.
