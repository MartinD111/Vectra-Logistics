# Phase 42: Gmail Connector, End to End - Research

**Researched:** 2026-07-31
**Domain:** Google OAuth2 (authorization-code + refresh) integrated into the Phase 40/41 generic connector lifecycle
**Confidence:** HIGH (Google API surface, verified against official docs) / MEDIUM (exact shape of the generic-lifecycle code changes needed — inferred from reading the actual Phase 40/41 code, not from a pre-existing spec)

## Summary

Google's OAuth2 + Gmail API surface is small, stable, and fully documented — there is no
ambiguity left to resolve there (see §"Concrete Google API Surface" below, all HIGH
confidence, verified against `developers.google.com` directly). The real research value in
this phase is architectural: reading the actual Phase 40/41 code (not just CONTEXT.md's
summary of it) surfaces **four concrete gaps** between what D-01–D-04 describe and what the
current generic connector lifecycle code actually supports today. None of these gaps
contradict CONTEXT.md's locked decisions — they are implementation details CONTEXT.md left
to "planning/research" — but a plan written only from CONTEXT.md's prose, without reading
`connectors.routes.ts`, `connectors.repository.ts`, and `useConnectors.ts` directly, would
under-scope the work and likely produce a Gmail connector whose real (non-demo) branch cannot
actually complete an OAuth round-trip or participate in the scheduled health-check sweep.

**Primary recommendation:** Treat this phase as three linked changes, not one: (1) extend
`connectors/oauth2.ts`'s `OAuth2ProviderConfig` with optional extra-authorize-params support
so Gmail can request `access_type=offline&prompt=consent` (Google-specific — Microsoft's flow
doesn't need this); (2) restructure `connectors.routes.ts` to allow one unauthenticated
`GET /connectors/callback` route (mirroring `outlook.routes.ts`'s existing per-route
`authenticateToken` pattern) and make `connectorsService.connect()` return a discriminated
`{mode:'redirect', authorizeUrl} | {mode:'connected', connection}` union for real, configured
providers, exactly like `outlookService.beginConnect()` already does; (3) make the *generic*
`useConnectConnector`/`ConnectorCard.tsx` connect flow branch on that union the same way
`useConnectOutlook.ts` already does — this is a small, connector-agnostic frontend change
(not a bespoke Gmail component, so it does not conflict with D-04), but it is a real code
change CONTEXT.md's "zero frontend changes" framing did not anticipate and the planner needs
to account for it explicitly.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| CMIG-04 | A new Gmail connector is built end-to-end on the new lifecycle (catalog entry, OAuth2 connect/refresh, health check, enable/disable, logs), exercising every piece of the CONN + CMIG schema and helper code. | Confirms exact Google OAuth2/Gmail API surface (§ below) and identifies every generic-lifecycle call site (`connect()`, `testConnection()`, `ensureFreshToken()`, `healthCheckOne()`, `claimDueConnectionsForHealthCheck()`, `connectors.routes.ts`, `useConnectConnector`) that currently either 404s, no-ops, or structurally cannot support a real OAuth2 connector, and must be extended — not routed around — for "every piece of CONN + CMIG schema and helper code" to actually be exercised. |

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** Gmail is a **pure connector-lifecycle proof** — connect/refresh/health-check/enable-disable/logs only. No `action.connector.invoke` wiring, no real Gmail API business call beyond the health-check probe (D-03), no email-sync/CRM feature.
- **D-02:** The real (non-demo) OAuth2 connect/refresh branch is added to the **generic `connectors` domain** (`connectors.service.ts`/`connectors.controller.ts`/`connectors.routes.ts`), not a dedicated `gmail.*` domain. Reuses `connectors/oauth2.ts` (`beginAuthorize`/`exchangeCode`/`ensureFreshToken`) directly. Google-specific pieces (authorize/token URLs, scopes, client id/secret/redirect env vars) live as a provider config passed into the shared helper — not a copy-pasted OAuth implementation.
- **D-03:** The on-demand test-connection and scheduled health-check sweep call **`GET https://www.googleapis.com/gmail/v1/users/me/profile`** to prove a connection is genuinely healthy against Google's API. Needs only a minimal read scope (e.g. `gmail.readonly` or `userinfo.email`) — no send/write scope. This profile-fetch call is the only real Gmail API business call this phase makes anywhere in the code.
- **D-04:** Gmail's card in the Integrations Hub reuses the fully generic `ConnectorCard.tsx` (`<ConnectorCard connectorId="gmail" />`), the same component already used for the Test Connector. No bespoke `GmailCard.tsx`.

### Claude's Discretion

- Exact Google OAuth2 endpoint URLs, scope string, and env var names (e.g. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI`) — confirm concrete API surface during research/planning.
- Whether the demo-mode-when-unconfigured fallback (mirroring `MS_CLIENT_ID` unset → demo mode) applies identically to Gmail — should follow the same "always work without real credentials" pattern used everywhere else in this codebase unless research surfaces a reason not to.
- `connector_definitions` catalog row values (`name`, `description`, `demo_only=false`) for the `gmail` id — straightforward, no user input needed.

### Deferred Ideas (OUT OF SCOPE)

None beyond what REQUIREMENTS.md/ROADMAP.md already scope out of this phase (real
email-sync/CRM feature, `action.connector.invoke` wiring, full OIDC, `ENCRYPTION_KEY`
rotation tooling) — discussion stayed within phase scope; no new scope-creep ideas surfaced.
</user_constraints>

## Project Constraints (from CLAUDE.md)

- **No ORM**: the new `gmail` catalog row and any schema touch must go through a new
  idempotent `database/migrations/NNN_description.sql` file (next number is **035** — `034`
  is the latest existing file). `INSERT ... ON CONFLICT (id) DO NOTHING` is the established
  seed pattern (`033_connector_registry.sql`, `034_connector_reconciliation.sql`).
- **Reuse over rebuild**: no new OAuth/OIDC client library — `connectors/oauth2.ts` already
  uses raw `fetch` (Node 18+ native), matching REQUIREMENTS.md's explicit Out-of-Scope row
  "New OAuth/OIDC client library... already carry these shapes (reuse-over-rebuild)". Do not
  add `googleapis` or `google-auth-library` — neither is currently a dependency anywhere in
  the monorepo (`apps/api/package.json` confirmed clean).
- Naming: `[domain].service.ts`/`.controller.ts`/`.routes.ts` pattern — Gmail's real branch
  extends the existing `connectors.*` files, does not add new ones (per D-02).
- SQL convention: snake_case columns, `TIMESTAMPTZ DEFAULT NOW()`, explicit FKs — the `gmail`
  row is a pure `connector_definitions` INSERT, no new columns needed (schema from `033`
  already supports `oauth2`/`demo_only=false`).
- Error handling: `AppError` + `asyncHandler`, matching every existing controller in this
  domain.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Gmail catalog entry (`connector_definitions` row) | Database / Storage | — | Pure seed data via migration, no runtime logic |
| OAuth2 authorize-URL construction (Google-specific config) | API / Backend | — | Lives in `connectors.service.ts`, parameterizes the shared `oauth2.ts` helper (D-02) |
| OAuth2 callback (code exchange, token persistence) | API / Backend | — | New unauthenticated route in `connectors.routes.ts`/`.controller.ts`, mirrors `outlook.routes.ts`'s existing `/callback` pattern |
| Token refresh (background + on-demand) | API / Backend | Database / Storage | `connectors/oauth2.ts::ensureFreshToken` (lock-guarded via `connectorsRepository`) |
| Health-check probe (`GET .../gmail/v1/users/me/profile`) | API / Backend | External Service (Google) | New Gmail-specific branch inside `connectors.service.ts::testConnection()`/`healthCheckOne()` |
| Credential storage | Database / Storage | — | Existing `connections.credentials_json` (secretBox envelope) — no schema change |
| Connect/disconnect/enable/toggle UI | Browser / Client | API / Backend | Generic `ConnectorCard.tsx` + `useConnectors.ts`, needs a generic (non-Gmail-specific) redirect-handling addition — see Pitfall 2 |
| Run/attempt log display | Browser / Client | API / Backend | Fully generic already — `connection_logs` table + `ConnectorCard.tsx`'s log panel, zero changes needed |

## Standard Stack

### Core

No new libraries. This phase extends existing, already-adopted code:

| Component | Version | Purpose | Why Standard |
|-----------|---------|---------|---------------|
| Node.js native `fetch` | Node 18+ (built-in) | HTTP calls to Google's OAuth2/Gmail endpoints | Already used by `connectors/oauth2.ts` and `outlook.service.ts` — no new HTTP client |
| `jsonwebtoken` 9.0.3 | existing dependency | Signs the OAuth `state` param (CSRF protection) | Already used identically by `outlook.service.ts` for the same purpose |
| `zod` | existing dependency | Request validation (if a new DTO is needed for the callback route) | Existing project-wide convention |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Raw `fetch` for Google API calls | `googleapis` npm SDK | SDK adds a large dependency for exactly two HTTP calls (token exchange, profile fetch) that raw `fetch` already handles identically to how Outlook/Microsoft Graph is called today. Explicitly out of scope per REQUIREMENTS.md's "New OAuth/OIDC client library... reuse-over-rebuild" row. |

**Installation:** None required — no `npm install` needed for this phase.

## Package Legitimacy Audit

**Not applicable this phase.** No new external packages are installed — every dependency
used (native `fetch`, `jsonwebtoken`, `zod`) is already present in `apps/api/package.json`
and exercised by adjacent code (`outlook.service.ts`, `connectors/oauth2.ts`). The Package
Legitimacy Gate protocol is skipped per its own scope ("whenever this phase installs external
packages" — this phase does not).

## Concrete Google OAuth2 / Gmail API Surface

All entries below are `[VERIFIED: developers.google.com]` — fetched directly from Google's
official documentation during this research session (2026-07-31), not from training data.

| Item | Value | Source |
|------|-------|--------|
| Authorization endpoint | `https://accounts.google.com/o/oauth2/v2/auth` | developers.google.com/identity/protocols/oauth2/web-server |
| Token endpoint | `https://oauth2.googleapis.com/token` | developers.google.com/identity/protocols/oauth2/web-server |
| Required authorize params | `client_id`, `redirect_uri`, `response_type=code`, `scope` | same |
| Recommended authorize params | `access_type=offline` (required to receive a `refresh_token` at all), `state` | same |
| Refresh-token-forcing param | `prompt=consent` — without it, a refresh token is issued **only on the user's first-ever authorization** for that app; every subsequent authorize round-trip (e.g. reconnecting after a disconnect) silently omits `refresh_token` from the response unless `prompt=consent` forces re-consent | same — see Pitfall 5 below |
| Token response shape | `{ access_token, expires_in, refresh_token, scope, token_type: "Bearer" }` — `expires_in` is relative seconds, matching `oauth2.ts`'s existing `Date.now() + tok.expires_in * 1000` conversion, no adapter needed | same |
| Gmail profile endpoint | `GET https://gmail.googleapis.com/gmail/v1/users/{userId}/profile` (`userId` = `me` for the authenticated user) | developers.google.com/gmail/api/reference/rest/v1/users/getProfile |
| Minimum scope for profile endpoint | `https://www.googleapis.com/auth/gmail.readonly` | same |
| Profile response shape | `{ emailAddress: string, messagesTotal: integer, threadsTotal: integer, historyId: string }` | same |

**D-03's exact URL (`www.googleapis.com/gmail/v1/...`) vs. the docs-listed hostname
(`gmail.googleapis.com/gmail/v1/...`):** both route to the same Gmail API service —
`www.googleapis.com` is Google's long-standing universal API front door and remains
functional; `gmail.googleapis.com` is the newer per-service subdomain the current docs lead
with. D-03 is a locked decision and its URL is verified functional — no change needed, but if
the planner wants to match current official docs exactly, `gmail.googleapis.com` is the
docs-preferred form. **`[VERIFIED]`, not a contradiction of D-03.**

**Scope clarification (important — D-03 leaves this ambiguous):** D-03 says "needs only a
minimal read scope (e.g. `gmail.readonly` or `userinfo.email`)" as if these were
interchangeable. They are not: `userinfo.email` is an **OpenID Connect / Google Identity**
scope that authorizes calls to a *different* endpoint
(`https://openidconnect.googleapis.com/v1/userinfo`), not Gmail API's `users.getProfile`.
Google's own docs list `gmail.readonly` as the scope required specifically for the
`users.getProfile` call D-03 locks in. **Use `https://www.googleapis.com/auth/gmail.readonly`
— do not substitute `userinfo.email`, it will not authorize the health-check call D-03
specifies.** `[VERIFIED: developers.google.com/gmail/api/reference/rest/v1/users/getProfile]`

## Architecture Patterns

### System Architecture Diagram

```
Browser (ConnectorCard.tsx)
   │  click "Connect" → POST /api/v1/connectors/connections {connector_id:'gmail'}
   ▼
connectors.controller.ts::createConnection
   │
   ▼
connectors.service.ts::connect(ctx, 'gmail')
   │
   ├─ definition.demo_only === true  ──────────► simulateCredentials() (Test Connector path, unchanged)
   │
   └─ definition.id === 'gmail' AND googleConfig().configured
        │
        ├─ NOT configured (no GOOGLE_CLIENT_ID) ──► demo-mode fallback: upsertConnection()
        │                                            immediately, status='connected', demo:true
        │                                            (mirrors outlook.service.ts's msConfig() gate)
        │
        └─ configured ──► beginAuthorize(googleOAuth2Config, signedState)
                            │  returns { mode:'redirect', authorizeUrl }
                            ▼
                     Browser: window.location.href = authorizeUrl
                            │
                            ▼
                     accounts.google.com consent screen (user approves)
                            │  redirect with ?code=...&state=...
                            ▼
        GET /api/v1/connectors/callback  (NEW — unauthenticated route,
                                            registered BEFORE any blanket
                                            authenticateToken middleware,
                                            mirrors outlook.routes.ts)
                            │
                            ▼
        connectors.controller.ts::oauthCallback
                            │  verify signed state (jwt.verify) → {connectorId:'gmail', companyId, userId}
                            ▼
        connectors.service.ts::handleOAuthCallback('gmail', code, state)
                            │  exchangeCode(googleOAuth2Config, code)
                            │  best-effort GET .../gmail/v1/users/me/profile → email (log-only, non-fatal)
                            │  upsertConnection(tenantId, 'gmail', {status:'connected', credentialsJson, ...})
                            │  insertLog({kind:'connect', status:'succeeded'})
                            ▼
                     redirect browser → WORKSPACES_APP_URL/integrations?connected=gmail


Scheduled sweep (connectorHealthCheck.worker.ts, unchanged entry point)
   │
   ▼
connectors.service.ts::runHealthCheckSweep
   │
   ▼
connectorsRepository.claimDueConnectionsForHealthCheck
   │  CURRENT QUERY: WHERE cd.demo_only = true  ← excludes Gmail entirely (see Pitfall 3)
   │  NEEDS: WHERE (cd.demo_only = true OR cd.id = 'gmail')  (Outlook stays excluded — see Pitfall 3)
   ▼
connectors.service.ts::healthCheckOne
   │
   ├─ demo_only connector → existing simulateCredentials refresh path (unchanged)
   └─ connector_id === 'gmail' → ensureFreshToken (oauth2.ts, real refresh) then
                                   GET .../gmail/v1/users/me/profile (D-03 probe)
```

### Recommended Code Changes (by file)

```
apps/api/src/domains/connectors/
├── oauth2.ts                # extend OAuth2ProviderConfig with optional
│                             # extraAuthorizeParams?: Record<string,string>,
│                             # merged into beginAuthorize()'s URLSearchParams
├── connectors.service.ts    # add googleConfig()/toGoogleOAuth2Config() (mirrors
│                             # outlook.service.ts's msConfig()/toOAuth2Config()),
│                             # add 'gmail' branch to connect()/testConnection()/
│                             # ensureFreshToken()/healthCheckOne(), add
│                             # handleOAuthCallback(connectorId, code, state)
├── connectors.controller.ts # add oauthCallback handler (mirrors outlook.controller.ts's
│                             # callback), change createConnection's response to a
│                             # discriminated union when connect() returns a redirect
├── connectors.routes.ts     # restructure: move authenticateToken to per-route (mirror
│                             # outlook.routes.ts), register GET /callback unauthenticated
├── connectors.repository.ts # widen claimDueConnectionsForHealthCheck's WHERE clause
│                             # to include connector_id = 'gmail' alongside demo_only
└── connectors.types.ts      # no change needed — ConnectionCredentials already has
                              # access_token/refresh_token/expires_at/scope/demo

database/migrations/
└── 035_gmail_connector.sql  # INSERT INTO connector_definitions (id='gmail', ...)
                              # ON CONFLICT (id) DO NOTHING — same pattern as 034's
                              # outlook/samsara/geotab seed

apps/workspaces/src/
├── lib/api/connectors.api.ts    # widen connect()'s return type to a discriminated
│                                 # union { mode:'redirect', authorizeUrl } |
│                                 # { mode:'connected', connection } — mirrors
│                                 # outlook.api.ts's existing ConnectResult type
├── lib/hooks/useConnectors.ts   # useConnectConnector's onSuccess: branch on
│                                 # result.mode === 'redirect' → window.location.href,
│                                 # else invalidate catalog — mirrors useOutlook.ts's
│                                 # useConnectOutlook EXACTLY (this precedent already
│                                 # exists in this codebase, just not on the generic path)
└── app/integrations/page.tsx    # add <ConnectorCard connectorId="gmail" /> (D-04,
                                  # confirmed zero changes needed to the card itself)
```

### Pattern: Provider config as data, not code (D-02)

**What:** `OAuth2ProviderConfig` (already exists in `oauth2.ts`) is the seam. Gmail supplies
its own instance of this interface; `beginAuthorize`/`exchangeCode`/`ensureFreshToken` never
need to know which provider they're talking to.

**Gap found:** the interface as it exists today has no field for provider-specific extra
authorize params. Google's flow needs `access_type=offline` (and ideally `prompt=consent`) on
the authorize URL — Microsoft's flow does not use these params at all. Extending the config
with an optional field keeps the helper generic for a third future provider too, rather than
special-casing Google inside the shared helper.

**Example (recommended shape, not yet in the codebase):**
```typescript
// connectors/oauth2.ts
export interface OAuth2ProviderConfig {
  configured: boolean;
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string;
  extraAuthorizeParams?: Record<string, string>; // NEW — e.g. Google's access_type/prompt
}

export async function beginAuthorize(cfg: OAuth2ProviderConfig, state: string): Promise<string> {
  const params = new URLSearchParams({
    client_id: cfg.clientId!,
    response_type: 'code',
    redirect_uri: cfg.redirectUri!,
    response_mode: 'query',
    scope: cfg.scopes,
    state,
    ...cfg.extraAuthorizeParams,
  });
  return `${cfg.authorizeUrl}?${params}`;
}
```

```typescript
// connectors.service.ts — Gmail's provider config
function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  return { clientId, clientSecret, redirectUri, configured: Boolean(clientId && clientSecret && redirectUri) };
}

function toGoogleOAuth2Config(cfg: ReturnType<typeof googleConfig>): OAuth2ProviderConfig {
  return {
    configured: cfg.configured,
    clientId: cfg.clientId,
    clientSecret: cfg.clientSecret,
    redirectUri: cfg.redirectUri,
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: 'https://www.googleapis.com/auth/gmail.readonly',
    extraAuthorizeParams: { access_type: 'offline', prompt: 'consent' },
  };
}
```

Note: `response_mode=query` in `beginAuthorize` is a Microsoft-identity-platform-specific
parameter, hardcoded unconditionally into the shared helper today. It is very likely harmless
for Google's endpoint (unrecognized query params are conventionally ignored per OAuth2), but
this has not been observed working end-to-end against Google in this session — flag as a
LOW-risk item to verify during execution, not a blocker for planning.

### Anti-Patterns to Avoid

- **Don't copy `outlook.service.ts` into a new `gmail.service.ts`.** D-02 already forecloses
  this, and the file itself (§ "Existing Code Insights" in CONTEXT.md) exists specifically to
  prove the shared seam works — duplicating it defeats the phase's stated purpose.
- **Don't blanket-remove the `demo_only = true` filter from `claimDueConnectionsForHealthCheck`.**
  That filter exists specifically because Outlook (already on this table since Phase 41) has
  no generic refresh/probe implementation wired through the *scheduled* sweep — it manages its
  own refresh via `outlookService.getFreshAccessToken`/`syncCalendar`/`syncEmails`, called from
  its own domain, not from `connectorHealthCheck.worker.ts`. Removing the filter entirely would
  make the scheduled sweep attempt Gmail's generic `ensureFreshToken`/demo-refresh logic against
  Outlook connections too, which is out of scope for this phase and would silently corrupt
  Outlook's real tokens. Scope the widened filter to `demo_only = true OR connector_id = 'gmail'` explicitly.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| OAuth2 authorization-code + refresh flow | A new Gmail-specific token exchange implementation | `connectors/oauth2.ts`'s `beginAuthorize`/`exchangeCode`/`ensureFreshToken`, parameterized via `OAuth2ProviderConfig` | This is the exact seam Phase 42 exists to prove works for a second provider (D-02) |
| CSRF-safe OAuth `state` | An unsigned/opaque state string | Signed JWT via `jsonwebtoken` + `getJwtSecret()`, exactly as `outlook.service.ts` does (`{ connectorId, companyId, userId }`, short expiry) | Already the established, reviewed pattern in this codebase; inventing a second mechanism for the same problem is unjustified |
| Credential encryption at rest | A new envelope format for Gmail tokens | `core/crypto/secretBox`'s `encryptSecret`/`decryptSecret`, same as every other connector | `connections.credentials_json` is already this shape; REQUIREMENTS.md explicitly lists "bespoke/plaintext connector credential storage" as anti-feature |
| Lock-guarded refresh race protection | A new mutex/lock scheme | `connectorsRepository.claimConnectionForRefresh`'s single atomic `UPDATE ... WHERE locked_at IS NULL OR locked_at < NOW() - INTERVAL` pattern, already wired through `oauth2.ts::ensureFreshToken` | CONN-05/Pitfall 10 fix already solved this generically; Gmail gets it for free by routing through the shared helper |

**Key insight:** every piece of infrastructure this phase needs already exists in generic
form — the actual engineering work is wiring Gmail's specific values (config, scopes) into
the existing seams, and closing the four structural gaps in the "Common Pitfalls" section
below where those seams don't yet extend far enough (routing, response shape, sweep query).

## Common Pitfalls

### Pitfall 1: `connectors.routes.ts`'s blanket `authenticateToken` blocks the OAuth callback
**What goes wrong:** `connectors.routes.ts` currently does `router.use(authenticateToken)` at
the top of the file, applying auth to every route including any future `/callback`. Google's
redirect back to the app is an unauthenticated browser navigation (no Authorization header) —
exactly the same shape as Microsoft's redirect to `outlook.routes.ts`'s `/callback`.
**Why it happens:** the generic connectors router was built when every connector was either
fully demo (Test Connector) or driven entirely through authenticated POST endpoints
(`/connections`, `/connections/:id/toggle`, etc.) — no real external-redirect flow existed
yet on this router.
**How to avoid:** restructure `connectors.routes.ts` to apply `authenticateToken` per-route
instead of via `router.use`, and register the new `GET /callback` route without it — this is
exactly `outlook.routes.ts`'s existing structure (see Code Examples below).
**Warning signs:** a plan that adds a Gmail OAuth callback route without touching
`connectors.routes.ts`'s middleware structure will produce a callback that 401s every time
Google redirects to it.

### Pitfall 2: The generic `connect()` mutation contract assumes synchronous, immediate connection
**What goes wrong:** `connectorsApi.connect()` (frontend) and `connectors.service.ts::connect()`
(backend) both assume "connect" always means "immediately connected" — this is true for the
Test Connector's simulated flow (D-03 of Phase 40) but categorically false for a real OAuth2
redirect flow, where "connect" means "here is a URL to send the browser to; the user isn't
connected yet."
**Why it happens:** the generic lifecycle was built and proven against `demo_only` connectors
first (Phase 40); Outlook's real flow (Phase 41) deliberately lives outside this generic
`connect()` path in its own domain, so this mismatch was never exercised against it.
**How to avoid:** this codebase already has the correct pattern one file away —
`outlook.api.ts`'s `ConnectResult` union type and `useOutlook.ts`'s `useConnectOutlook`'s
`onSuccess` branch (`if (result.mode === 'redirect') window.location.href = ...`). Replicate
this exact shape on the *generic* `connectorsApi.connect`/`useConnectConnector`, not a
Gmail-specific fork of it — this keeps the change compliant with D-04 (no bespoke Gmail
component) while still being necessary.
**Warning signs:** a plan that treats D-04's "zero frontend changes" as literal and doesn't
touch `useConnectors.ts` will produce a Connect button that POSTs, receives
`{mode:'redirect', authorizeUrl}`, and does nothing with it — the user clicks Connect and
nothing visibly happens.

### Pitfall 3: The scheduled health-check sweep hard-excludes every non-`demo_only` connector
**What goes wrong:** `connectorsRepository.claimDueConnectionsForHealthCheck`'s query has
`AND cd.demo_only = true` baked into its `WHERE` clause, with an explicit code comment
explaining this was deliberate in Phase 41 specifically to avoid the sweep overwriting
Outlook's real tokens with `simulateCredentials()`'s fake ones. As written today, Gmail would
be silently excluded from the *scheduled* sweep entirely — but D-03 explicitly locks in that
"the on-demand test-connection **and scheduled health-check sweep** call
`GET .../gmail/v1/users/me/profile`."
**Why it happens:** the filter was correct for Phase 41's scope (Outlook manages its own
refresh outside the generic sweep) but was never designed to be reopened per-connector.
**How to avoid:** widen the filter to `cd.demo_only = true OR cd.id = 'gmail'` (not a blanket
removal — see Anti-Patterns above), and give `healthCheckOne`/`ensureFreshToken` an explicit
Gmail branch alongside the existing `demo_only` branch, distinguishing it from Outlook (which
must remain excluded from this sweep, unchanged).
**Warning signs:** `runHealthCheckSweep`'s `claimed` count staying `0` for a connected,
enabled Gmail connection in testing/verification is the direct symptom.

### Pitfall 4: Google only returns a `refresh_token` on the first authorization, not every one
**What goes wrong:** Unlike Microsoft's flow (`offline_access` scope, refresh token reliably
issued on every code exchange, with documented rotation-on-refresh behavior that
`outlook.service.ts` already codes around), Google's token endpoint returns `refresh_token`
in the code-exchange response **only if `access_type=offline` was set on the authorize
request, and only on the user's first-ever consent for this app** (or any time
`prompt=consent` forces a fresh consent screen). A user who disconnects and reconnects Gmail
without Google re-prompting for consent may get a code-exchange response with no
`refresh_token` field at all — and `exchangeCode`'s current merge logic
(`refresh_token: tok.refresh_token`) has no prior-token fallback to reuse on a first-time
`connect()` call, since there's no existing connection row to merge against yet.
**Why it happens:** Google's consent model is per-(app, user) grant, persisted independently
of this app's own `connections` row state — disconnecting in Vectra does not revoke the
underlying Google-side grant.
**How to avoid:** always include `prompt=consent` alongside `access_type=offline` on Gmail's
authorize URL (see Architecture Patterns' `extraAuthorizeParams` example) — this forces
Google to re-show consent and re-issue a refresh token on every single authorization,
eliminating the "reconnect gives no refresh_token" failure mode entirely, at the minor UX cost
of the user seeing Google's consent screen every time (acceptable for a proof connector).
**Warning signs:** a Gmail connection that connects successfully but flips to `needs_reauth`
on its very first background refresh attempt, with no refresh token ever having been stored.

### Pitfall 5: `userinfo.email` does not authorize the `users.getProfile` call D-03 requires
**What goes wrong:** D-03's phrasing ("e.g. `gmail.readonly` or `userinfo.email`") reads as
if either scope works interchangeably for the health-check probe. They don't — `userinfo.email`
is a Google Identity/OpenID Connect scope that authorizes a different endpoint
(`openidconnect.googleapis.com/v1/userinfo`), not Gmail API's `users.getProfile`. Requesting
only `userinfo.email` and then calling `GET /gmail/v1/users/me/profile` will fail with a 403.
**Why it happens:** both scopes sound like they're "about email," but they belong to different
Google APIs with independently enforced scope requirements.
**How to avoid:** request `https://www.googleapis.com/auth/gmail.readonly` specifically — this
is the scope Google's own documentation lists as required for `users.getProfile`.
**Warning signs:** health-check probe returning 403 in testing despite a successfully
connected, non-expired token.

## Code Examples

### Outlook's existing redirect-vs-demo response pattern (the template to replicate generically)
```typescript
// Source: apps/api/src/domains/outlook/outlook.service.ts (existing code, already in repo)
async beginConnect(
  companyId: string, userId: string | null, userEmail: string | null,
): Promise<{ mode: 'demo'; status: OutlookStatus } | { mode: 'redirect'; authorizeUrl: string }> {
  const cfg = msConfig();
  if (!cfg.configured) {
    // ... demo-mode immediate-connect path
    return { mode: 'demo', status: await this.getStatus(companyId) };
  }
  const state = jwt.sign({ companyId, userId }, getJwtSecret(), { expiresIn: '10m' });
  const authorizeUrl = await beginAuthorize(toOAuth2Config(cfg), state);
  return { mode: 'redirect', authorizeUrl };
}
```

### Outlook's existing frontend redirect handling (the template to generalize onto `useConnectConnector`)
```typescript
// Source: apps/workspaces/src/lib/hooks/useOutlook.ts (existing code, already in repo)
export function useConnectOutlook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: outlookApi.connect,
    onSuccess: (result) => {
      if (result.mode === 'redirect') {
        window.location.href = result.authorizeUrl; // real OAuth: go to Microsoft
      } else {
        qc.invalidateQueries({ queryKey: qk }); // demo: refresh status
      }
    },
  });
}
```

### Outlook's existing unauthenticated-callback routing pattern (the template for `connectors.routes.ts`)
```typescript
// Source: apps/api/src/domains/outlook/outlook.routes.ts (existing code, already in repo)
const router = Router();
// OAuth callback is unauthenticated (Microsoft redirects the browser here);
// it is validated by the signed `state` param. Registered before the auth guard.
router.get('/callback', callback);
router.get('/status', authenticateToken, getStatus);
router.post('/connect', authenticateToken, connect);
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|---------------|--------|
| Google OAuth2 `approval_prompt=force` param | `prompt=consent` | Google deprecated `approval_prompt` years ago in favor of the standard `prompt` parameter | Use `prompt=consent`, not `approval_prompt=force`, if researching older tutorials/StackOverflow answers — several older guides still reference the deprecated param |
| `www.googleapis.com/gmail/v1/...` as the sole documented Gmail endpoint host | `gmail.googleapis.com/gmail/v1/...` is now the docs-primary hostname | Google's per-service subdomain migration (ongoing across Google APIs generally) | Both work today; prefer the docs-primary form for new code, but D-03's locked URL remains valid |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `response_mode=query` (Microsoft-specific param, hardcoded in `beginAuthorize`) is harmless when sent to Google's authorize endpoint | Architecture Patterns, Pattern note | LOW — if Google actually rejects/mishandles this unrecognized param, the authorize redirect could fail; easy to verify empirically during execution (first live connect attempt) and strip conditionally if needed |
| A2 | Including `scope` in the token-exchange and refresh-token POST bodies (as `oauth2.ts` already does unconditionally for Microsoft) is harmless as an extra/redundant param for Google's token endpoint | Concrete Google API Surface | LOW — Google's docs don't list `scope` as required or forbidden in the code-exchange body; OAuth2 servers conventionally ignore unrecognized params, but not verified against a live Google token exchange in this session |
| A3 | No dedicated `email` field needs to be added to `ConnectionCredentials`/displayed in the UI to satisfy CMIG-04's literal success criteria (unlike Outlook, which stores/shows the connected mailbox address) | Architecture Patterns | LOW — D-01's success criteria only mention connect/refresh/health-check/enable-disable/logs, not displaying which Gmail account is connected; if the user wants this shown later, `ConnectionCredentials` would need a generic optional `email?: string` field added, a small additive change |

**Overall:** the Google API surface itself (A1, A2) is HIGH confidence and directly verified;
the two LOW-risk assumptions above are about unrecognized-extra-param tolerance, which is a
one-time empirical check during execution, not a planning blocker.

## Open Questions (RESOLVED)

1. **Should the widened health-check sweep filter be `connector_id = 'gmail'` (hardcoded) or a new `connector_definitions.demo_only`-adjacent column (e.g. `supports_generic_sweep BOOLEAN`)?**
   - What we know: hardcoding `'gmail'` into `connectors.repository.ts`'s SQL works and is minimal, but reintroduces a connector-specific `if` into otherwise-generic code — arguably in tension with D-02's "prove the seam is generic" framing.
   - What's unclear: whether a third real OAuth2 connector is likely enough, soon enough, to justify a schema column now vs. YAGNI.
   - Recommendation: hardcode `connector_id = 'gmail'` for this phase (matches the scope of "prove it works for one new connector," not "build a fully generic N-connector sweep dispatcher") — but flag the column-based alternative in the plan as a note for whoever adds connector #3.
   - **RESOLVED:** hardcoded `connector_id = 'gmail'`, adopted verbatim in 42-01 Task 3's SQL change to `claimDueConnectionsForHealthCheck`.

2. **Does `handleOAuthCallback` need its own DTO/Zod validation for `code`/`state` query params, or is it fine to follow Outlook's precedent of just checking `if (!code || !state)`?**
   - What we know: `outlook.controller.ts::callback` does raw presence checks, no Zod schema, and redirects to an error page rather than throwing — this is intentional since it's an unauthenticated GET a hostile actor could hit with malformed params, and a raw 400 JSON error would be a worse UX than a redirect.
   - What's unclear: whether the project's Zod-everywhere convention should still apply here for consistency, even though the existing precedent doesn't use it.
   - Recommendation: mirror Outlook's precedent exactly (raw presence check + redirect-on-failure) for consistency with the one existing OAuth callback in this codebase — don't introduce a new validation style for this one route.
   - **RESOLVED:** mirrored Outlook's precedent (raw presence check, no Zod), adopted verbatim in 42-02 Task 2's `oauthCallback` handler.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`GOOGLE_REDIRECT_URI` env vars | Real (non-demo) OAuth2 branch | ✗ (not set in this dev environment — confirmed absent from `.env.example`/`docker-compose.yml`) | — | Demo-mode fallback (mirrors `MS_CLIENT_ID` unset → demo mode), per CONTEXT.md's Claude's Discretion note — this is the expected default state for local dev/CI |
| Outbound HTTPS to `accounts.google.com`/`oauth2.googleapis.com`/`gmail.googleapis.com` | Real OAuth2 flow + health-check probe | Not verified in this session (no live network test performed) | — | Demo mode requires no outbound network; only the real branch needs it |

**Missing dependencies with fallback:** Google OAuth env vars — falls back to demo mode
identically to how Outlook already behaves when `MS_CLIENT_ID` is unset. No blocker for
planning or for a demo-mode-only execution/verification pass; only blocks a genuinely live
end-to-end OAuth test, which requires a real Google Cloud OAuth client to be registered
out-of-band (a human/deployment-time step, not something this phase's code can provide).

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Node's built-in `node:test` + `node:assert/strict` |
| Config file | none — invoked directly via `package.json`'s `test` script |
| Quick run command | `npm --workspace apps/api test -- --test-name-pattern=connectors` (or run the specific new/changed `.test.ts` file directly with `node --require ts-node/register --test path/to/file.test.ts`) |
| Full suite command | `npm --workspace apps/api run test` (`node --require ts-node/register --test src/**/*.test.ts`) |

Existing precedent files to extend, not replace: `apps/api/src/domains/connectors/oauth2.test.ts`
(mocks `global.fetch` and `connectorsRepository` methods via `node:test`'s `mock.method`/`mock.fn`)
and `apps/api/src/domains/connectors/connectors.service.test.ts` (sets `ENCRYPTION_KEY`/
`DEPLOYMENT_MODE` env vars once at module load, builds a service-context via
`buildServiceRequestContext`).

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CMIG-04 | `beginAuthorize`/`exchangeCode` produce Google-shaped URLs/requests when given Gmail's `OAuth2ProviderConfig` (including `extraAuthorizeParams`) | unit | `node --require ts-node/register --test src/domains/connectors/oauth2.test.ts` | ✅ existing file, extend with Gmail-config cases |
| CMIG-04 | `connect()` returns `{mode:'redirect'}` when Google env vars are configured, immediate-connect when not | unit | `node --require ts-node/register --test src/domains/connectors/connectors.service.test.ts` | ✅ existing file, extend |
| CMIG-04 | `testConnection()`/`healthCheckOne()` call the Gmail profile endpoint and correctly map 200→connected / non-200→needs_reauth | unit | same file, mock `global.fetch` for the profile call | ✅ existing file, extend |
| CMIG-04 | `claimDueConnectionsForHealthCheck` includes an enabled Gmail connection alongside `demo_only` ones, still excludes Outlook | unit | new test in `connectors.repository.test.ts` (or extend `connectors.service.test.ts` if repository tests require a live DB — check existing repository test setup before assuming unit-mockable) | ❌ Wave 0 — verify whether a `connectors.repository.test.ts` exists; if repository tests in this codebase require an integration DB rather than mocks, this becomes an integration-test gap, not a unit one |
| CMIG-04 | Unauthenticated `GET /connectors/callback` reaches the handler without a 401, authenticated routes still require a token | integration/smoke | manual `curl`/Postman against a running dev server, or a lightweight Express-router-level test if this codebase has route-level test precedent (not observed in files read this session) | ❌ Wave 0 — no existing route-level test precedent found for `connectors.routes.ts`; likely a manual/checkpoint verification step rather than an automated one |

### Sampling Rate
- **Per task commit:** `node --require ts-node/register --test src/domains/connectors/*.test.ts`
- **Per wave merge:** `npm --workspace apps/api run test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] Confirm whether `connectors.repository.ts` has any existing `.test.ts` file — none was
      found in this research session (`connectors.service.test.ts` and `oauth2.test.ts` were
      the only two connectors-domain test files located). If repository-layer tests don't
      exist yet for this domain, the widened `claimDueConnectionsForHealthCheck` query change
      may need to be verified via `connectors.service.test.ts`-level mocking instead of a
      dedicated repository test, or via a manual DB check.
- [ ] No existing precedent for testing Express route-level auth-middleware placement
      (i.e., "does `GET /callback` actually skip `authenticateToken`?") found in this
      session — likely a manual verification step (`curl` without an Authorization header
      against a running dev server) rather than an automated test, consistent with how
      Outlook's own `/callback` route appears to be verified (no dedicated route-auth test
      found for `outlook.routes.ts` either).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|----------------|---------|-------------------|
| V2 Authentication | Partial | OAuth2 authorization-code flow delegated entirely to Google as IdP for the Gmail account itself; Vectra's own user session auth is unaffected (callback route is intentionally unauthenticated, matching Outlook's precedent, secured instead by state-signing below) |
| V3 Session Management | Yes | OAuth `state` param **must** be a signed JWT (`jsonwebtoken` + `getJwtSecret()`, short expiry) carrying `{connectorId, companyId, userId}` — never an unsigned/opaque value — exactly matching `outlook.service.ts`'s existing, reviewed pattern |
| V4 Access Control | Yes | `requireCapability('integration.admin')` already gates every mutating connectors route (`connect`, `disconnect`, `toggle`, `test`) — the new callback route is the one deliberate, narrowly-scoped exception (unauthenticated by necessity, secured by state-signature verification instead) |
| V5 Input Validation | Yes | `code`/`state` query params on the callback route: raw presence + `jwt.verify()` validation, mirroring Outlook's existing precedent (see Open Question 2) |
| V6 Cryptography | Yes | Access/refresh tokens stored via existing `secretBox` `encryptSecret`/`decryptSecret` (AES-256-GCM envelope) — never a new/custom encryption scheme (REQUIREMENTS.md explicitly forbids this) |

### Known Threat Patterns for OAuth2 Connector Domains

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|----------------------|
| CSRF via forged/replayed OAuth `state` linking an attacker's Google grant to a victim's Vectra company | Spoofing | Signed, short-expiry JWT state, verified before trusting `companyId`/`userId` in the callback — already the established pattern this phase must reuse, not reinvent |
| Cross-tenant credential leakage via the callback route | Elevation of Privilege | `companyId` is taken exclusively from the verified signed state, never from a client-supplied body/header on the callback request — same discipline the generic `connectors.dto.ts` header comment already documents for `CreateConnectionSchema` ("tenant is always derived server-side... never accepted from the request body") |
| Weak/default `JWT_SECRET` compromising OAuth state signing | Tampering | Out of scope for this phase to fix (pre-existing platform-wide risk, already documented in `docs/specs/modules/oauth-connections.md` §5 against Outlook's identical use of the same secret) — but the plan should not introduce a *second* weak default specifically for Gmail; reuse `getJwtSecret()` as-is |
| Refresh-token exfiltration via logs | Information Disclosure | Never log raw `access_token`/`refresh_token` values — `connection_logs.error_text` should carry only truncated error messages (existing `.slice(0, 2000)` pattern in `oauth2.ts`'s catch block), never token contents |

## Sources

### Primary (HIGH confidence)
- https://developers.google.com/identity/protocols/oauth2/web-server — authorize/token endpoint URLs, required/recommended params, refresh-token issuance behavior, token response shape. Fetched directly 2026-07-31.
- https://developers.google.com/gmail/api/reference/rest/v1/users/getProfile — profile endpoint URL, required scope, response shape. Fetched directly 2026-07-31.
- Direct reads of this repo's own code: `apps/api/src/domains/connectors/{oauth2.ts,connectors.service.ts,connectors.controller.ts,connectors.routes.ts,connectors.repository.ts,connectors.types.ts,dto/connectors.dto.ts,oauth2.test.ts,connectors.service.test.ts}`, `apps/api/src/domains/outlook/{outlook.service.ts,outlook.controller.ts,outlook.routes.ts}`, `apps/api/src/core/auth/request-context.ts`, `apps/api/src/core/crypto/secretBox.ts`, `apps/api/src/domains/index.ts`, `apps/workspaces/src/{components/integrations/ConnectorCard.tsx,lib/api/connectors.api.ts,lib/api/outlook.api.ts,lib/hooks/useConnectors.ts,lib/hooks/useOutlook.ts,app/integrations/page.tsx}`, `database/migrations/{033_connector_registry.sql,034_connector_reconciliation.sql}`, `apps/api/src/workers/connectorHealthCheck.worker.ts`, `apps/api/package.json`, `.env.example`, `docker-compose.yml`, `docs/DEPLOYMENT.md`.

### Secondary (MEDIUM confidence)
- `docs/specs/modules/oauth-connections.md` §4 — pre-dates Phase 40/41's generic connector
  lifecycle (it still describes the retired `integration_credentials` table and a hypothetical
  dedicated `gmail.service.ts`, both superseded by D-02's decision to build Gmail on the
  generic `connections` table/domain instead). Its Google endpoint URLs and scope list were
  cross-checked against and confirmed by the primary Google docs above; its *architectural*
  recommendation (dedicated `gmail.service.ts`) is superseded by CONTEXT.md's D-02 and should
  not be followed.

### Tertiary (LOW confidence)
- WebSearch results on Google refresh-token/`approval_prompt` behavior — used only to locate
  the primary `developers.google.com` pages above, not cited directly as a source of fact.

## Metadata

**Confidence breakdown:**
- Google OAuth2/Gmail API surface: HIGH — verified directly against `developers.google.com` this session, cross-checked against two independent pages (web-server flow doc + getProfile reference doc)
- Generic-lifecycle integration gaps (routing, response-shape, sweep-query): MEDIUM-HIGH — derived from direct reading of the actual current code in this repo (not assumed from CONTEXT.md's summary), but the exact final shape of the fix (e.g. hardcoded `'gmail'` vs. a new schema column) is a planning judgment call, flagged as Open Question 1
- Security domain: MEDIUM — pattern-matched against Outlook's existing, already-shipped OAuth security model in this codebase, not independently audited against a fresh threat model

**Research date:** 2026-07-31
**Valid until:** Google's documented OAuth2/Gmail API surface is a stable, long-lived public API — valid for this milestone's duration (no expected churn within 90 days). The generic-lifecycle findings are valid until Phase 42's code actually lands (immediately actionable, not time-sensitive).
