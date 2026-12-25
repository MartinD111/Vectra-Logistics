# Deployment & Topology

Vectra is a monorepo (npm workspaces) that ships **three independently
deployable frontends** sharing **one backend API** and a set of shared packages.

```
apps/marketplace  → Vectra Marketplace   (Next.js, port 3000)
apps/workspaces   → Vectra Workspaces    (Next.js, port 3001)
apps/cmr          → Vectra CMR Manager   (Next.js, port 3002)
apps/api          → Express API          (port 8080, shared by all three)
packages/*        → ui, auth, api-client, data, types, config (shared)
```

## Local development

Everything runs from the repo root via Docker Compose:

```bash
cp .env.example .env      # then edit secrets
docker compose up --build
```

| Service        | URL                     |
|----------------|-------------------------|
| Marketplace    | http://localhost:3000   |
| Workspaces     | http://localhost:3001   |
| CMR Manager    | http://localhost:3002   |
| API            | http://localhost:8080   |
| Matching engine| http://localhost:8001   |
| Postgres       | localhost:5433          |
| Redis          | localhost:6380          |

The frontends share one dev image (`Dockerfile.web.dev`, built from the repo
root so workspace packages resolve); each service overrides the command with its
own `npm run dev:<app>`. To run a single app outside Docker:

```bash
npm install            # once, at the repo root
npm run dev:workspaces # or dev:marketplace / dev:cmr / dev:api
```

## Production images

Each app has its own multi-stage `Dockerfile` built **from the repo root**
(required so `packages/*` are available), producing a Next.js standalone bundle.
Pass the repo's `VERSION` file as a build arg so the image is stamped with the
release it was built from:

```bash
export VERSION=$(cat VERSION)
docker build -f apps/marketplace/Dockerfile --build-arg VERSION="$VERSION" --build-arg NEXT_PUBLIC_API_URL=https://api.vectra.app -t vectra-marketplace .
docker build -f apps/workspaces/Dockerfile  --build-arg VERSION="$VERSION" --build-arg NEXT_PUBLIC_API_URL=https://api.vectra.app -t vectra-workspaces  .
docker build -f apps/cmr/Dockerfile         --build-arg VERSION="$VERSION" --build-arg NEXT_PUBLIC_API_URL=https://api.vectra.app -t vectra-cmr         .
docker build -f apps/api/Dockerfile         --build-arg VERSION="$VERSION" -t vectra-api         .
```

Standalone output is monorepo-aware via `outputFileTracingRoot` in each app's
`next.config.mjs`; the server entry lands at `apps/<app>/server.js`.

## Subdomain routing (production)

Map each app to a subdomain of one parent domain so the session cookie can be
shared (see SSO below):

| App          | Suggested host           |
|--------------|--------------------------|
| Marketplace  | `marketplace.vectra.app` |
| Workspaces   | `app.vectra.app`         |
| CMR Manager  | `cmr.vectra.app`         |
| API          | `api.vectra.app`         |

Set these per-app env vars (used by the app-switcher and cross-app links):

```
NEXT_PUBLIC_API_URL=https://api.vectra.app
NEXT_PUBLIC_MARKETPLACE_URL=https://marketplace.vectra.app
NEXT_PUBLIC_WORKSPACES_URL=https://app.vectra.app
NEXT_PUBLIC_CMR_URL=https://cmr.vectra.app
```

## Single sign-on (SSO)

One login flows through all three surfaces. The JWT is stored in a cookie by
`@vectra/auth`:

- **Dev:** host-only cookie on `localhost`, shared across ports 3000/3001/3002.
  A `localStorage` mirror is kept as a fallback.
- **Production:** set `NEXT_PUBLIC_COOKIE_DOMAIN=.vectra.app` (note the leading
  dot) so the cookie is shared across all subdomains. The cookie is marked
  `secure` automatically over HTTPS.

On load each app calls `GET /api/auth/me` to validate the session server-side
rather than trusting a client-decoded token. Logging out anywhere clears the
shared cookie, logging the user out everywhere.

## Fresh install (on-premise)

A customer or their IT partner can go from a fresh checkout to a running,
secured instance without manual SQL or default credentials, using the
one-shot installer:

1. **Set the build/deploy env vars** required by `docker-compose.prod.yml`
   (`POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB`, `WORKSPACES_APP_URL`,
   `API_PUBLIC_URL`, `NEXT_PUBLIC_*_URL` per app, `VERSION`). Copy
   `.env.example` to `.env` and fill these in — everything else below is
   generated for you.
2. **Start the database and cache only:**
   ```bash
   export VERSION=$(cat VERSION)
   docker compose -f docker-compose.prod.yml up -d postgres redis
   ```
3. **Run the installer** (builds the API image if needed, then runs
   one-shot inside it with your host `.env` bind-mounted so generated secrets
   persist after `--rm` exits):
   ```bash
   docker compose -f docker-compose.prod.yml build api
   docker compose -f docker-compose.prod.yml run --rm -v "$(pwd)/.env:/repo/.env" api npm run install:on-prem
   ```
   This generates a unique `JWT_SECRET` + `ENCRYPTION_KEY` (never a repo or
   prior-install value), creates exactly one company and one real admin
   account (never `admin@admin.com`), runs all pending migrations via the
   same runner used for upgrades (see below), writes `DEPLOYMENT_MODE=on-prem`
   into `.env`, and — optionally, if you have a local Gemma/Ollama endpoint
   reachable from the API container — configures it as the company's AI
   provider. It refuses to re-run against an already-installed system unless
   you pass `--force`.
4. **Build and start the rest of the stack:**
   ```bash
   docker compose -f docker-compose.prod.yml build
   docker compose -f docker-compose.prod.yml up -d
   ```
5. **Confirm the install:**
   ```bash
   curl https://<your-api-host>/health
   ```
   Expect `"status":"OK"` with live `dependencies.postgres`/`dependencies.redis`
   both `"up"`, and log in as the admin account created in step 3.

See "Inbound connectivity" below for what needs to be reachable from the
public internet (short answer: nothing, for a fresh install — only
`/api/webhooks/*` and `/api/pod/*` need it, and only once you're taking live
traffic).

## Upgrading a running install

First-run and upgrade share the same migration path: a `schema_migrations`
tracking table plus `npm run migrate` (`apps/api/src/scripts/migrate.ts`)
applies pending numbered files from `database/migrations/` in order,
idempotently, recording each as it runs. There is no manual per-file `psql`
step — see `CHANGELOG.md` for what shipped in each release.

1. **Pull the new release.** `git fetch --tags` then `git checkout vX.Y.Z`
   (check `CHANGELOG.md` for the latest tag/section).
2. **Rebuild the images stamped with the new version.** Export the `VERSION`
   env var from the repo's `VERSION` file, then build:
   ```bash
   export VERSION=$(cat VERSION)
   docker compose -f docker-compose.prod.yml build
   ```
   (`VERSION` is passed as a build arg into all 4 images.)
3. **Run pending migrations before restarting.**
   ```bash
   docker compose -f docker-compose.prod.yml run --rm api npm run migrate
   ```
   This is the same runner used on first-run, idempotent, and safe to run
   even when there are zero pending files.
4. **Restart the stack on the new images.**
   ```bash
   docker compose -f docker-compose.prod.yml up -d
   ```
5. **Confirm the upgrade.**
   ```bash
   curl https://<your-api-host>/health
   ```
   Check the returned `version` field matches the tag checked out in step 1.

## Inbound connectivity

If you're placing Vectra behind a reverse proxy or firewall, only two route
prefixes need to be reachable from outside your network:

| Route | Why it must be public | Notes |
|-------|----------------------|-------|
| `/api/webhooks/*` | Samsara and Geotab push GPS/telematics events to your server via signed webhook (HMAC-verified). There is no polling alternative today — if this route isn't reachable, telematics updates stop. | Only needed if you use Samsara or Geotab integration. |
| `/api/pod/*` | Drivers upload signed proof-of-delivery photos from a single-use link on their phone — often from the road, not your office network. | Deliberately unauthenticated (token-scoped per link), by design. |

Everything else — the three frontend apps, the rest of the API, admin
tooling — should stay on your internal network / VPN. There is no
functional requirement for the general API or UI to be internet-reachable.

**Outlook / Microsoft 365 setup:** if you enable live Outlook integration,
the OAuth callback needs to be reachable by whichever browser completes the
admin's sign-in at setup time — this does not need to be the public
internet if the admin configuring it is on your LAN/VPN, but it will fail
if the admin is external and no ingress exists at all. See the "Outlook /
Microsoft 365 integration" section below for the exact callback URL to
register.

**Recommended posture:** run a reverse proxy (nginx, Caddy, Traefik, your
cloud LB) that exposes only `/api/webhooks/*` and `/api/pod/*` publicly,
and routes everything else so it's reachable only from your internal
network or VPN. A fully air-gapped install (no public ingress at all) will
lose telematics webhooks and public POD upload links — that's a real
tradeoff to make consciously, not a bug.

**`TRUST_PROXY_HOPS` is required whenever a reverse proxy is in front of the
API.** Set it to the exact number of proxy hops (usually `1`) in your `.env`.
Without it, Express doesn't trust the proxy's `X-Forwarded-For` header: the
`/api/auth/*` rate limiter (HRD-02) will throw on every request that carries
one, and `req.ip` elsewhere resolves to the proxy's address rather than the
real client's. Set this to match your actual topology — trusting more hops
than you actually have lets a client spoof `X-Forwarded-For` to bypass rate
limiting.

## Outlook / Microsoft 365 integration

The Outlook connector links a company mailbox so programs and automations can
read and send mail. It runs in two modes:

- **Demo mode (default):** with no Microsoft credentials set, clicking *Connect
  Outlook* simulates a successful link (marked `DEMO` in the UI). The whole
  flow, status, and disconnect work — useful for development and demos.
- **Live mode:** set the `MS_*` env vars and the same *Connect* button starts the
  real Microsoft OAuth sign-in.

### Enabling live mode

1. In the [Azure / Entra admin center](https://entra.microsoft.com) → **App
   registrations** → **New registration**.
2. Set a **Redirect URI** (Web) to your API callback:
   `https://api.your-domain/api/v1/outlook/callback`
   (dev: `http://localhost:8080/api/v1/outlook/callback`).
3. Under **Certificates & secrets**, create a **client secret**.
4. Under **API permissions**, add Microsoft Graph **delegated** permissions:
   `Mail.Read`, `Mail.Send`, `offline_access`, `openid`, `profile`, `email`.
5. Set the API env vars (see `.env.example`):
   ```
   MS_CLIENT_ID=<application (client) id>
   MS_CLIENT_SECRET=<client secret value>
   MS_REDIRECT_URI=https://api.your-domain/api/v1/outlook/callback
   MS_TENANT=common            # or your tenant id for single-tenant
   WORKSPACES_APP_URL=https://app.your-domain
   ```

Tokens are stored per-company in `integration_credentials` (encrypt this column
at rest in production — CLAUDE.md §8). The OAuth `state` is a short-lived signed
JWT that carries the company id through the round-trip and is validated on the
callback, which is otherwise unauthenticated.
