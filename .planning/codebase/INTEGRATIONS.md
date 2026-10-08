# External Integrations

**Analysis date:** 2026-10-08. Source inventory; provider credentials/contracts and production configuration were not exercised. Severity and acceptance gates: `.planning/audits/2026-10-08-INTEGRATIONS-OPS.md`.

## APIs and external services

| Integration | Current source behavior | Remaining verification |
|---|---|---|
| Outlook | `domains/outlook`: authorization-code OAuth, signed expiring state, encrypted tokens in `connections`, lock-guarded refresh, paginated sent-items sync, calendar sync, token accessor | Real tenant/consent/revoke; robust watermark; received history; throttling/calendar pagination |
| Gmail | `domains/connectors`: real OAuth/profile probe where Google credentials configured, capability-gated demo fallback | Profile probe does not implement full mailbox business ingestion; production compose does not expose Google credentials |
| Samsara/Geotab integrations | Encrypted credentials, connection-bound HMAC/token verification; GPS handlers log without fleet updates; REST location is fixed Ljubljana stub | Device map/persistence, selected real provider contract, duplicate route removal |
| Samsara/Geotab connector webhooks | Public route checks signature-header presence only, trusts body tenant and changes load/stop state | **Security blocker:** cryptographic authentication and connection-derived tenant; replay/order/geofence binding |
| Teltonika/Ruptela/generic ingress | Codecs/IMEI mapping, readings/live state/Redis, geofence/compliance/ETA | **Security blocker:** existing company UUID accepted as secret, wildcard ciphertext lookup; timestamp ordering and actual hardware fixtures |
| TIMOCOM/Transporeon | Encrypted config, mock prices and publication; HTTP code branches for live prices/publish/withdraw | Non-mock Test Connection only delays then succeeds; status getter always published; endpoint/auth/payload contracts unverified |
| Python matching | Implemented `/ltl-match`, `/ltl-bundle`, `/rank-carriers`; dummy `/match`, partial placeholder `/batch-match` | Started queue worker requests missing `/api/predict` and absent assignment_scores table; shipped-runtime HTTP/persistence contract |
| OpenAI/Gemini/local AI | Company selected provider/model, encrypted cloud keys, backend cloud and browser local transport | Availability of selected provider/model/local endpoint must be tested for selected deployment |

Shared `connectors/oauth2.ts:42` is confidential-client authorization-code flow, **not PKCE**: no challenge/verifier. Previous map claimed PKCE incorrectly.

## Communications/documents

- Campaigns send via Graph recipient-by-recipient; disconnected mode writes send_error; campaign audit still says email_campaign.sent (`campaigns.service.ts`).
- Dispatch packet PDF rate confirmation/BOL uses Graph attachments; missing mailbox falls back simulated without a production mode gate. Load dispatch_packet_sent_at is stamped for simulated/failed transmission too.
- EDI X12 204/990/214/210 parse/generate/import/audit exists. Local generation is not transport: no implemented AS2/SFTP/VAN found. EDI waterfall starts response timer after local generation. Import204 lacks transactional replay guard.
- POD photo upload includes expiry/single-use/byte-validation coverage. Bytes are local; replacement without durable storage loses them.

## Storage and identity

- PostgreSQL `DATABASE_URL` and tenant WHERE clauses; no assumption of schema-level RLS.
- Redis `REDIS_URL` for cache and BullMQ. Queue URL parser supports host/port/password/TLS, omits username/database (`core/queue/index.ts`).
- API `uploads/` served at `/uploads`, no production upload volume or object-storage implementation.
- Shared JWT auth/SSO cookie via `@vectra/auth`; `NEXT_PUBLIC_COOKIE_DOMAIN` controls cross-domain cookie.
- AES-256-GCM `core/crypto/secretBox` encrypts connection/provider credentials; generated internal API keys store SHA256 hashes.
- Capability system gates some writes/demo fallback, applied inconsistently in new integration domains.
- Hardened `integrations/webhook.service.ts` authentication coexists with insecure connector webhook and hardware-secret resolver. Tests for one route do not certify duplicate paths.

## Incoming routes

| Prefix | Actual authentication/effect |
|---|---|
| `/api/v1/outlook/callback` | Public browser GET, signed state + Microsoft code exchange |
| `/api/v1/connectors/callback` | Public browser GET, connector OAuth |
| `/api/v1/integrations/webhooks/...` | Connection-bound signature/token; GPS processing currently log-only |
| `/api/v1/connectors/webhooks/:provider` | Public insecure signature-presence validation and state mutation |
| `/api/v1/telematics/ingress/:provider` | Public hardware forwarding with insecure tenant-secret resolver |
| `/api/webhooks/*` | `server.ts` mounts yard gate routes, **not** telematics |
| `/api/pod/*` | Public token-scoped driver photo flow |
| `/api/v1/campaigns/track/open/:token` | Public token tracking pixel |

Deployment doc says `/api/webhooks/*` is telematics; proxy allowlists and vendor registration must use actual inventory.

## Background work and realtime

- Started: matching, email-sync (15 min), event-outbox dispatcher, connector-health (60 sec) poll, tender timeout worker.
- Telematics polling has no startup caller and generates random Ljubljana GPS, persists fresh timestamps and drives proximity status if enabled. Do not activate unchanged.
- Outlook sweep filters connected but not enabled; generic toggle does not disable its sweep/token usage.
- Socket.io configured origin allowlist, JWT handshake, company/user/project rooms; service bus publishes events.
- Worker handles are discarded on startup; no explicit SIGTERM drain. `/health` checks PostgreSQL/Redis only, not queue backlog/engine/stuck jobs.

## Environment

- Core: DATABASE_URL, REDIS_URL, JWT_SECRET, ENCRYPTION_KEY, DEPLOYMENT_MODE, PORT, VERSION, TRUST_PROXY_HOPS, CORS_ALLOWED_ORIGINS.
- Microsoft: MS_CLIENT_ID, MS_CLIENT_SECRET, MS_REDIRECT_URI, MS_TENANT, WORKSPACES_APP_URL. Scopes openid/profile/email/offline_access/Mail.Read/Mail.Send/Calendars.Read.
- Google: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI; expose deliberately for selected production scope.
- Engine: MATCHING_ENGINE_URL; compose internal http://matching-engine:8000.
- Browser: NEXT_PUBLIC_API_URL, NEXT_PUBLIC_MARKETPLACE_URL, NEXT_PUBLIC_WORKSPACES_URL, NEXT_PUBLIC_CMR_URL, NEXT_PUBLIC_COOKIE_DOMAIN. Current builders do not receive these values.
- Provider credentials in encrypted connection/config rows; legacy global webhook-secret logic must be consolidated.

No secrets printed or provider actions performed in audit.

## Observability/deployment

- `/health` now checks SQL SELECT 1/Redis PING and returns version with 200/503. Prior constant-OK map was obsolete.
- Activity/connector/EDI/outbox audit exists; console logging is common; no repository-configured external monitoring collector found.
- Production compose health checks DB/cache only. Complete tested TLS/proxy topology not packaged.
- Installer writes generated env inside disposable API container without bind mount; compose needs secrets before invocation. CI/backup/restore drill evidence absent.
- Provider acceptance, encrypted-key/file recovery, upgrades and role-specific browser UAT still required.
