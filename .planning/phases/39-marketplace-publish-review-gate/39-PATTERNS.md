# Phase 39: Marketplace Publish & Review Gate - Pattern Map

**Mapped:** 2026-07-26
**Files analyzed:** 17
**Analogs found:** 17 / 17 (16 exact self-extension matches, 1 role-match for the one genuinely new file)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `database/migrations/032_plugin_marketplace_review.sql` | migration | batch (idempotent DDL) | `database/migrations/031_plugins.sql` | exact |
| `apps/api/src/domains/plugins/plugins.types.ts` (extend) | model/types | CRUD | itself (existing file) | exact |
| `apps/api/src/domains/plugins/plugins.repository.ts` (extend) | repository | CRUD + transaction | itself (existing file) | exact |
| `apps/api/src/domains/plugins/plugins.service.ts` (extend) | service | CRUD + state machine | itself (existing file) | exact |
| `apps/api/src/domains/plugins/plugins.controller.ts` (extend) | controller | request-response | itself (existing file) | exact |
| `apps/api/src/domains/plugins/plugins.routes.ts` (extend) | route | request-response | itself (existing file) | exact |
| `apps/api/src/domains/plugins/dto/plugins.dto.ts` (extend) | validation/DTO | request-response | itself (existing file) | exact |
| `apps/api/src/core/auth/marketplaceReviewer.ts` (new) | middleware | request-response | `apps/api/src/core/config/cors.ts` (env-list parsing) + `apps/api/src/core/capabilities/index.ts` (`requireCapability` middleware shape) | role-match (composite) |
| `apps/api/src/core/auth/request-context.ts` (extend) | config/provider | transform | itself (existing file) | exact |
| `.env.example` (extend) | config | — | itself (existing file, existing `MS_CLIENT_ID`-style comment blocks) | exact |
| `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` (new) | test | request-response (real DB) | `apps/api/src/domains/folders/folders.integration.test.ts` | exact |
| `apps/api/src/core/auth/marketplaceReviewer.test.ts` (new) | test | request-response | `apps/api/src/domains/plugins/plugins.service.test.ts` | role-match |
| `apps/api/src/domains/plugins/plugins.service.test.ts` (extend) | test | request-response | itself (existing file) | exact |
| `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` (extend) | component | CRUD (via hooks) | itself (existing file) | exact |
| `apps/workspaces/src/components/settings/MarketplaceReviewQueue.tsx` (new) | component | CRUD (via hooks) | `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` | exact (same admin-gated card shape, list+action) |
| `apps/workspaces/src/app/settings/marketplace-review/page.tsx` (new) | route (Next.js page) | request-response | `apps/workspaces/src/app/settings/page.tsx` | exact |
| `apps/workspaces/src/lib/api/plugins.api.ts` (extend) | service (API client) | request-response | itself (existing file) | exact |
| `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` (extend) or new `usePluginReview.ts` | hook | request-response (React Query) | `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` | exact |

## Pattern Assignments

### `database/migrations/032_plugin_marketplace_review.sql` (migration)

**Analog:** `database/migrations/031_plugins.sql` (full file read — 201 lines)

**Header/idempotency pattern** (lines 1-17):
```sql
-- Migration: Backend Plugin Registry & Install. Apply after 030. Idempotent.
--
-- Establishes the schema every later Phase 37 plan builds on: ...

-- plugin_versions rows are never UPDATEd after insert — the only write path
-- is INSERT ... ON CONFLICT DO NOTHING, structurally enforcing PLG-02
-- immutability. UNIQUE NULLS NOT DISTINCT (not a plain UNIQUE) is required
-- so that NULL-owner (builtin) rows still dedupe correctly on re-seed.
CREATE TABLE IF NOT EXISTS plugin_versions ( ... )
```
Copy: descriptive header comment naming the migration's number, what it applies after, and idempotency guarantee. Use `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for additive columns (matches RESEARCH.md's exact recommended `032_*.sql` body already drafted in RESEARCH.md lines 211-254 — use that draft directly, it already follows this file's conventions).

**Constraint/index pattern** (lines 32-37):
```sql
CONSTRAINT plugin_versions_publisher_id_version_uniq
  UNIQUE NULLS NOT DISTINCT (publisher_company_id, plugin_id, version)
);

CREATE INDEX IF NOT EXISTS plugin_versions_plugin_latest_idx
  ON plugin_versions (publisher_company_id, plugin_id, version_major DESC, version_minor DESC, version_patch DESC);
```
Named constraints referenced later by `ON CONFLICT ON CONSTRAINT <name>`; explicit `CREATE INDEX IF NOT EXISTS` for query optimization.

**Backfill pattern** (lines 184-200): `INSERT ... SELECT ... ON CONFLICT ... DO NOTHING` for backfilling existing rows — same shape RESEARCH.md's draft migration uses to backfill `status='published'` on existing builtin rows.

---

### `apps/api/src/domains/plugins/plugins.types.ts` (extend)

**Analog:** itself, full file (43 lines)

**Current shape to extend** (lines 1-17):
```typescript
export type PluginOrigin = 'builtin' | 'company' | 'ai' | 'marketplace';

export interface PluginVersionRow {
  id: string;
  publisher_company_id: string | null;
  plugin_id: string;
  version: string;
  version_major: number;
  version_minor: number;
  version_patch: number;
  origin: PluginOrigin;
  title: string;
  manifest: Record<string, unknown>;
  declared_action_kinds: string[];
  created_by: string | null;
  created_at: Date;
}
```
Add `status`, `submitted_at`, `reviewed_by`, `reviewed_by_email`, `review_reason`, `reviewed_at`, `published_at` fields matching the migration's new columns. Add a `PluginReviewStatus` union type: `'draft' | 'submitted' | 'rejected' | 'published' | 'revoked'`, following the exact same union-type convention `PluginOrigin` already uses on line 1.

---

### `apps/api/src/domains/plugins/plugins.repository.ts` (extend — the domain's centerpiece for this phase)

**Analog:** itself, full file (296 lines)

**Imports pattern** (lines 1-8):
```typescript
import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import type {
  PluginInstallDetail,
  PluginInstallRow,
  PluginOrigin,
  PluginVersionRow,
} from './plugins.types';
```

**Existing visibility-predicate methods to REPLACE with `plugin_versions_visible($1)` calls** (lines 26-67):
```typescript
async listVisiblePlugins(tenantId: string): Promise<PluginVersionRow[]> {
  const { rows } = await db.query<PluginVersionRow>(
    `SELECT DISTINCT ON (plugin_id) * FROM plugin_versions
     WHERE publisher_company_id IS NULL OR publisher_company_id = $1
     ORDER BY plugin_id, version_major DESC, version_minor DESC, version_patch DESC`,
    [tenantId],
  );
  return rows;
}

async getVersion(tenantId: string, pluginId: string, version: string): Promise<PluginVersionRow | null> {
  const { rows } = await db.query<PluginVersionRow>(
    `SELECT * FROM plugin_versions
     WHERE (publisher_company_id IS NULL OR publisher_company_id = $1)
       AND plugin_id = $2 AND version = $3`,
    [tenantId, pluginId, version],
  );
  return rows[0] ?? null;
}
```
Both this method and `latestVersionFor`/`listVersions` (lines 36-67) hand-duplicate the same `publisher_company_id IS NULL OR = $1` predicate — this phase's migration collapses all four into `SELECT ... FROM plugin_versions_visible($1)` (see RESEARCH.md Pattern 2, lines 262-282, for the exact rewritten shape). **This is the single most load-bearing change in the whole phase (MKT-03 / Pitfall 5) — do not let any new read path re-duplicate the WHERE clause by hand.**

**Immutable-insert pattern to mirror for `submitForReview`/`approve`/`reject`/`revoke` writes** (lines 131-176, `insertVersion`):
```typescript
// First-ever `plugin_versions` INSERT issued from application code — ...
// Deliberately has NO `ON CONFLICT DO NOTHING` (unlike insertInstall below) —
// a real id/version collision ... must surface as a genuine `23505`
// constraint violation for the service layer to translate into an
// AppError(409, ...), not silently return a fabricated/undefined row.
async insertVersion(client: PoolClient, input: { ... }): Promise<PluginVersionRow> {
  const { rows } = await client.query<PluginVersionRow>(
    `INSERT INTO plugin_versions (...) VALUES (...) RETURNING *`,
    [...],
  );
  return rows[0];
}
```
The new `markSubmitted`/`markAutoApproved`/`markApproved`/`markRejected`/`markRevoked` methods should follow the sibling `updateInstallVersion` shape instead (lines 211-226) — single-row `UPDATE ... WHERE id = $1 ... RETURNING *`, taking a `PoolClient` first parameter so the caller can wrap it in one transaction, exactly like every other state-changing repository method in this file.

**`ON CONFLICT DO NOTHING` skip-on-conflict pattern for D-14's import** (lines 192-209, `insertInstall`):
```typescript
async insertInstall(client: PoolClient, input: { ... }): Promise<PluginInstallRow | null> {
  const { rows } = await client.query<PluginInstallRow>(
    `INSERT INTO plugin_installs (...)
     VALUES (...)
     ON CONFLICT (tenant_id, plugin_id) DO NOTHING
     RETURNING *`,
    [...],
  );
  return rows[0] ?? null;
}
```
`importCatalog()` should follow this exact "returns null/no row on conflict, caller decides what that means" shape — RESEARCH.md's Pattern 5 code example (lines 430-457) already drafts the concrete import method in this style.

**Batched grants pattern** (lines 96-106) — reusable if the review queue needs any batched cross-row lookup (e.g. batching `declared_action_kinds` display across multiple submitted rows):
```typescript
const { rows: grantRows } = await db.query<{ plugin_install_id: string; kinds: string[] }>(
  `SELECT plugin_install_id, array_agg(action_kind) AS kinds
   FROM installed_action_grants
   WHERE plugin_install_id = ANY($1::uuid[])
   GROUP BY plugin_install_id`,
  [installIds],
);
```

---

### `apps/api/src/domains/plugins/plugins.service.ts` (extend)

**Analog:** itself, full file (413 lines)

**Imports pattern** (lines 1-7):
```typescript
import { db } from '../../core/db';
import { AppError } from '../../core/errors/AppError';
import { assertCapability } from '../../core/capabilities';
import { RequestContext, requireCompanyId, requireUserId } from '../../core/auth/request-context';
import { pluginsRepository } from './plugins.repository';
import { AuthorPluginSchema, InstallPluginSchema, UpgradePluginInstallSchema } from './dto/plugins.dto';
import type { PluginInstallDetail, PluginVersionRow } from './plugins.types';
```
New submit/approve/reject/revoke/export/import methods add `requireMarketplaceReviewer` to this import block (from the new `core/auth/marketplaceReviewer.ts`) instead of `assertCapability` for the 5 reviewer-gated methods.

**Single-connection transaction pattern to mirror exactly for every state-transition method** (lines 58-93, `install()`):
```typescript
const client = await db.connect();
let install;
try {
  await client.query('BEGIN');
  install = await pluginsRepository.insertInstall(client, { ... });
  if (!install) {
    await client.query('ROLLBACK');
    throw new AppError(409, 'Plugin is already installed for this company');
  }
  await pluginsRepository.replaceInstallGrants(client, { ... });
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```
`approve()`/`reject()`/`revoke()` are simpler single-row updates and don't strictly need this shape (a plain `pluginsRepository.markX()` pooled call may suffice per RESEARCH.md's `revoke()` example below), but if any method writes to more than one table (e.g. an approve that also touches a review-log row, should planning choose that shape) it MUST use this exact `BEGIN/COMMIT/ROLLBACK/finally client.release()` pattern — never a bare pooled multi-statement write.

**Action-set comparison helpers to REUSE, never reimplement** (lines 18-32):
```typescript
private normalizeActionSet(kinds: string[]): string[] {
  return Array.from(new Set(kinds)).sort();
}

private actionSetsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
```
D-Pattern 4 (patch-release auto-approval) calls these two private methods directly — do not write a second comparison helper.

**Ownership-check pattern to mirror for `submitForReview`'s D-11 "only the publishing company can submit its own version" rule** (lines 34-56, install()'s validation shape; also see the AI-authored id-collision check at lines 130-136):
```typescript
const version = await pluginsRepository.getVersion(tenantId, pluginId, parsed.data.version);
if (!version) throw new AppError(404, 'Plugin version not found');
// ownership/state guard BEFORE opening any transaction:
if (version.publisher_company_id !== tenantId) {
  throw new AppError(403, '...');
}
```

**Structured error-code pattern** (lines 310-319, `upgrade()`'s `action_set_changed`):
```typescript
throw new AppError(
  400,
  `This version's action set changed to [${declaredNew.join(', ')}] — re-confirm the exact new set before upgrading`,
  'action_set_changed',
  { declared: declaredNew },
);
```
`AppError(status, message, code?, details?)` — the 3rd/4th args are the machine-readable contract the frontend branches on (see `AppError.ts` and `InstalledPluginsCard.tsx`'s `onUpgradeClick` below). Use this same 4-arg shape for D-04's "reject/revoke reason required" validation error if the frontend needs to branch on it structurally, and for any 409 state-conflict errors (`'already submitted'`, `'not published'`, etc.).

**Full method-level analog for `revoke()`** — already fully drafted in RESEARCH.md (lines 566-583) using exactly this file's conventions (`assertCapability` swapped for `requireMarketplaceReviewer`, `AppError` guards, delegates the actual UPDATE to a repository method). Use that draft directly as the plan action content.

---

### `apps/api/src/domains/plugins/plugins.controller.ts` (extend)

**Analog:** itself, full file (44 lines) — every existing handler is 2-4 lines, thin delegation only.

**Full pattern** (lines 1-24):
```typescript
import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { pluginsService } from './plugins.service';

export const listAvailablePlugins = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const plugins = await pluginsService.listAvailable(requireRequestContext(req));
  res.json({ plugins });
});

export const installPlugin = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const install = await pluginsService.install(requireRequestContext(req), req.params.id, req.body);
  res.status(201).json({ install });
});

export const uninstallPluginInstall = asyncHandler(async (req: RequestWithContext, res: Response) => {
  await pluginsService.uninstall(requireRequestContext(req), req.params.id);
  res.status(204).send();
});
```
Every one of the 6 new handlers (`submitPluginForReview`, `listReviewQueue`, `approveVersion`, `rejectVersion`, `revokeVersion`, `exportCatalog`, `importCatalog`) follows this exact `asyncHandler(async (req, res) => { ... service call ...; res.json/status(...).json/send(); })` shape — extract params/body, call one service method, set status code, done. No try/catch (handled by `asyncHandler`/global error handler).

---

### `apps/api/src/domains/plugins/plugins.routes.ts` (extend)

**Analog:** itself, full file (37 lines)

**Full pattern including the T-37-14 literal-before-wildcard convention** (lines 1-37):
```typescript
import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import { authorPlugin, grantInstallCapabilities, installPlugin, ... } from './plugins.controller';

const router = Router();
router.use(authenticateToken);

// `/installs`-prefixed literal routes must be registered before the generic
// `/:id/...` wildcard routes below, or Express would greedily match
// `installs` as an `:id` param value (T-37-14).
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), grantInstallCapabilities);
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

router.post('/author', requireCapability('program.build'), authorPlugin);

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);

export default router;
```
New routes: `router.post('/installs/:id/submit', requireCapability('workspace.admin'), submitPluginForReview);` goes in the existing `/installs/*` literal block (same T-37-14 rule). The new `/marketplace/*` prefix is a second literal-segment group and must ALSO be registered before the generic `/:id/*` wildcards at the bottom — see RESEARCH.md lines 491-517 for the exact drafted route block (already follows this file's convention, use directly).

---

### `apps/api/src/domains/plugins/dto/plugins.dto.ts` (extend)

**Analog:** itself, full file (81 lines)

**Zod schema + type-export pattern** (lines 1-18):
```typescript
import { z } from 'zod';
import { ACTION_KINDS } from '../../actions/actions.types';

export const InstallPluginSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).min(0),
});

export const UpgradePluginInstallSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).optional(),
});

export type InstallPluginDto = z.infer<typeof InstallPluginSchema>;
export type UpgradePluginInstallDto = z.infer<typeof UpgradePluginInstallSchema>;
```
New schemas: `ReviewDecisionSchema` (reject/revoke — a required, non-empty `reason` string per D-04), `SubmitForReviewSchema` (likely `z.object({})` — empty body, matches the "no body" comment convention on `grantCapabilities` in the service file), `ImportBundleSchema` (validates the export bundle shape from RESEARCH.md lines 400-423). Follow the same "deliberately does NOT include tenant_id/company_id" comment convention (lines 20-22) — tenant scope always comes from `requireCompanyId(ctx)`, never the body.

**Validation-message extraction helper to reuse** (from `plugins.service.ts` lines 9-15):
```typescript
function validationMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues?: Array<{ message: string }> }).issues;
    return issues?.[0]?.message ?? 'Invalid plugin payload';
  }
  return 'Invalid plugin payload';
}
```

---

### `apps/api/src/core/auth/marketplaceReviewer.ts` (NEW file)

**Analog 1 (env allow-list parsing shape):** `apps/api/src/core/config/cors.ts`, full file (43 lines)

```typescript
// Request-time, not boot-time: it never calls `process.exit()` and always
// returns an array (possibly empty) — it is up to the caller to decide what
// an empty allowlist means. `process.env` is read lazily, inside the function
// body only (never at module scope).
export function getAllowedOrigins(): string[] {
  const raw = process.env.CORS_ALLOWED_ORIGINS;
  if (raw) {
    const explicit = raw
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
    if (explicit.length > 0) {
      return explicit;
    }
  }
  ...
}
```
Copy this exact lazy-read/split/trim/filter shape for `getReviewerAllowlist()` (comma-separated `MARKETPLACE_REVIEWERS`, lowercase-normalized for case-insensitive email match).

**Analog 2 (middleware-wrapping-an-async-check shape):** `apps/api/src/core/capabilities/index.ts`, lines 150-174 (`assertCapability`/`requireCapability`):
```typescript
export function assertCapability(
  ctx: RequestContext,
  capability: CapabilityName,
  metadata: Record<string, unknown> = {},
): void {
  const result = capabilityService.can(ctx, capability, metadata);
  if (!result.allowed) {
    throw new AppError(403, `Forbidden: missing capability ${capability}`);
  }
}

export function requireCapability(capability: CapabilityName, metadata: Record<string, unknown> = {}) {
  return (req: RequestWithContext, _res: Response, next: NextFunction) => {
    try {
      const ctx = requireRequestContext(req);
      assertCapability(ctx, capability, metadata);
      next();
    } catch (error) {
      next(error);
    }
  };
}
```
`requireMarketplaceReviewer(ctx)` is the async-checker analog to `assertCapability` (but does a DB lookup, so it's `async`); a thin `requireMarketplaceReviewerMw` Express middleware wraps it exactly like `requireCapability` does, except it must `await` the check inside a `try { ... next(); } catch (error) { next(error); }` block since the inner check is now async. **Full concrete implementation already drafted in RESEARCH.md lines 306-333 — use directly, it already imports `db`/`AppError`/`RequestContext` following this exact codebase's conventions.**

---

### `apps/api/src/core/auth/request-context.ts` (extend — `DeploymentCapabilities`)

**Analog:** itself, full file (106 lines)

**Current shape** (lines 13-19, 36-44):
```typescript
export interface DeploymentCapabilities {
  mode: DeploymentMode;
  allowsLocalAiProxy: boolean;
  allowsSelfSignup: boolean;
  allowsExplicitFallbacks: boolean;
  requiresTrustedPublicEdges: boolean;
}

export function buildDeploymentCapabilities(mode: DeploymentMode): DeploymentCapabilities {
  return {
    mode,
    allowsLocalAiProxy: mode === 'on-prem',
    allowsSelfSignup: mode === 'cloud',
    allowsExplicitFallbacks: true,
    requiresTrustedPublicEdges: true,
  };
}
```
Add `allowsCatalogImport: boolean` to the interface and `allowsCatalogImport: mode === 'on-prem'` to the builder, following the exact `mode === '...'` derivation shape already used for `allowsLocalAiProxy`/`allowsSelfSignup`.

**IMPORTANT — fixture-update fallout:** Every test file constructing a `DeploymentCapabilities` object by hand must add the new field or TS strict mode fails the build. Confirmed hand-built fixtures exist in:
- `apps/api/src/domains/folders/folders.integration.test.ts` lines 40-46 (`adminCtx()` helper)
- `apps/api/src/domains/plugins/plugins.service.test.ts` lines 26-33 (`ctx()` helper)
Grep `requiresTrustedPublicEdges` across `*.test.ts` before finalizing this migration's tasks to find every fixture needing the new field (RESEARCH.md explicitly flags this).

---

### `.env.example` (extend)

**Analog:** itself — existing comment-block convention for optional env vars (e.g. `MS_CLIENT_ID`, `CORS_ALLOWED_ORIGINS`).

```
# Marketplace reviewer allow-list (optional). Comma-separated emails authorized
# to approve/reject/revoke cross-company plugin submissions and export the
# on-prem catalog bundle. Leave unset to disable marketplace review entirely
# (submissions stay stuck at 'submitted', which is the safe default).
# MARKETPLACE_REVIEWERS=alice@company.com,bob@company.com
```
(Exact block already drafted in RESEARCH.md lines 335-342 — use directly.)

---

### `apps/api/src/domains/plugins/plugins.marketplace.integration.test.ts` (NEW file)

**Analog:** `apps/api/src/domains/folders/folders.integration.test.ts` (read lines 1-80 of 100+)

**Fixture scaffolding pattern** (lines 10-73):
```typescript
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { db } from '../../core/db';
import { RequestContext } from '../../core/auth/request-context';

const company1Id = randomUUID();
const company2Id = randomUUID();
const testCompanyIds = [company1Id, company2Id, ...];

function adminCtx(companyId: string): RequestContext {
  return {
    user: { id: adminUserId, role: 'admin', company_id: companyId, is_verified: true },
    companyId,
    roles: ['admin'],
    workspaceId: companyId,
    requestId: 'integration-test',
    deploymentMode: 'cloud',
    deploymentCapabilities: {
      mode: 'cloud',
      allowsLocalAiProxy: false,
      allowsSelfSignup: true,
      allowsExplicitFallbacks: true,
      requiresTrustedPublicEdges: true,
      // + allowsCatalogImport: false  (once request-context.ts is extended)
    },
  };
}

before(async () => {
  await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'Integration Test Co 1'), ...`, [...]);
  ...
});

after(async () => {
  await db.query(`DELETE FROM event_outbox WHERE tenant_id = ANY($1::uuid[])`, [testCompanyIds]);
  ...
});
```
Real Postgres, dedicated throwaway `company_id`s (never reused fixtures), full `before`/`after` cleanup lifecycle scoped to those ids. **A concrete, ready-to-use draft for MKT-03's specific tenant-isolation proof is already written in RESEARCH.md lines 586-637** (two companies, one published + one draft `plugin_versions` row, asserting `plugin_versions_visible($1)` includes/excludes correctly) — use that draft directly as the plan action content, adapted to this file's exact fixture-cleanup conventions shown above.

---

### `apps/api/src/core/auth/marketplaceReviewer.test.ts` (NEW file)

**Analog:** `apps/api/src/domains/plugins/plugins.service.test.ts` (read lines 1-70 of larger file)

**Mock/fixture pattern** (lines 1-36):
```typescript
import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { RequestContext } from '../../core/auth/request-context';

afterEach(() => {
  mock.restoreAll();
});

function ctx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    user: { id: 'user-1', role: 'admin', company_id: 'tenant-1', is_verified: true },
    companyId: 'tenant-1',
    roles: ['admin'],
    workspaceId: 'tenant-1',
    requestId: 'request-1',
    deploymentMode: 'cloud',
    deploymentCapabilities: { mode: 'cloud', allowsLocalAiProxy: false, allowsSelfSignup: true, allowsExplicitFallbacks: true, requiresTrustedPublicEdges: true },
    ...overrides,
  };
}
```
`node:test`'s `mock.method(db, 'query', async () => ({ rows: [{ email: 'alice@company.com' }] }))` style mocking (same file, further down) — use to unit-test `requireMarketplaceReviewer` without a real DB round-trip: allow-listed email resolves/passes, non-allow-listed email throws 403, empty `MARKETPLACE_REVIEWERS` throws 403 with the "not configured" message.

---

### `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` (extend — D-05 submit action + D-09 revocation badge)

**Analog:** itself, full file (306 lines)

**Component/state shape and admin gate** (lines 38-62):
```typescript
export default function InstalledPluginsCard() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data: installs, isLoading } = useListInstalls();
  const uninstall = useUninstallPluginInstall();
  const upgrade = useUpgradePluginInstall();
  const grantCapabilities = useGrantCapabilities();

  const [uninstallErrors, setUninstallErrors] = useState<Record<string, string>>({});
  const [confirmUpgrade, setConfirmUpgrade] = useState<{ installId: string; version: string; actionKinds: string[]; } | null>(null);
  ...
  if (!isAdmin) return null;
```
D-05's "Submit for marketplace" button follows the exact same `useSubmitForReview()` mutation + per-row inline-error state pattern already used for `onUninstall`.

**Badge slot to REUSE for D-09's revocation warning** (lines 174-178, the "update available" badge):
```tsx
{install.update_available_version && (
  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
    Update to {install.update_available_version} available
  </span>
)}
```
D-09 says reuse this "same visual slot" — add a sibling conditional badge (e.g. `bg-red-50 text-red-700` tone) reading a new `revoked_reason`/`is_revoked` field on the installed plugin, in the same `flex items-center gap-2` row, right next to the version badge.

**Origin tone map to extend for the `marketplace` origin (D-06) already anticipated** (lines 25-30):
```typescript
const ORIGIN_TONE: Record<InstalledPlugin['origin'], string> = {
  builtin: 'bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-300',
  company: 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400',
  ai: 'bg-violet-50 text-violet-700 dark:bg-violet-900/20 dark:text-violet-400',
  marketplace: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400',
};
```
Already keyed for `marketplace` — no change needed here, confirms PLG-05's badge requirement is already wired.

**Two-step confirm-panel pattern to mirror for the submit action's confirmation copy** (lines 218-249, `confirmUpgrade` panel):
```tsx
{confirmUpgrade?.installId === install.install_id && (
  <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/10 p-3">
    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
      <AlertTriangle className="w-3.5 h-3.5" /> Upgrading to v{confirmUpgrade.version} changes this plugin&rsquo;s capabilities
    </p>
    ...
    <div className="flex items-center gap-2">
      <button type="button" onClick={onConfirmUpgrade} ... className="saas-button bg-primary-600 hover:bg-primary-500 text-white ...">Confirm and upgrade</button>
      <button type="button" onClick={() => setConfirmUpgrade(null)} ... className="saas-button bg-slate-100 ...">Cancel</button>
    </div>
  </div>
)}
```
D-05's submit confirmation ("this will be visible to reviewers cross-company") should follow this exact amber-panel two-button (Confirm/Cancel) shape.

**Error-branching-on-structured-code pattern** (lines 84-114, `onUpgradeClick`):
```typescript
onError: (e) => {
  if (e instanceof ApiError && e.code === 'action_set_changed') {
    ...
  } else {
    setUpgradeError(errMsg(e, 'Upgrade failed'));
  }
},
```
Mirrors `AppError`'s `code` field usage described above — reuse `errMsg()` helper (lines 32-36) for all new error states.

---

### `apps/workspaces/src/components/settings/MarketplaceReviewQueue.tsx` (NEW component, D-02/D-03)

**Analog:** `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` (same file as above — same `saas-card` shape, admin gate, list+per-row-action pattern)

Reuse: the outer `<div className="saas-card">` + `<h3>` header block (lines 149-159), the `isLoading` spinner block (lines 161-163), the per-row `rounded-xl border-2 ...` card shape (line 166), and the reason-required two-button confirm panel shape (lines 218-249) for approve/reject actions — reject requiring a filled-in `<textarea>` before the "Confirm reject" button enables, matching D-04's "short text reason" requirement. D-03 requires showing full manifest JSON — no existing raw-JSON-display precedent in this component; a plain `<pre className="text-xs ... overflow-x-auto">{JSON.stringify(manifest, null, 2)}</pre>` block inside the existing row-card shape is the minimal consistent addition (no new dependency).

---

### `apps/workspaces/src/app/settings/marketplace-review/page.tsx` (NEW page)

**Analog:** `apps/workspaces/src/app/settings/page.tsx`, full file (126 lines)

**Page-level pattern** (lines 1-31):
```tsx
'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import WorkspaceSettings from '@/components/workspaces/WorkspaceSettings';
import AiProviderCard from '@/components/settings/AiProviderCard';
import InstalledPluginsCard from '@/components/settings/InstalledPluginsCard';

export default function SettingsPage() {
  ...
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <h1 className="text-2xl font-bold dark:text-white">Account Settings</h1>
      <WorkspaceSettings />
      <AiProviderCard />
      <InstalledPluginsCard />
      ...
    </div>
  )
}
```
New page: `'use client'`, single `<h1>` + `max-w-4xl mx-auto ... space-y-8` wrapper, renders `<MarketplaceReviewQueue />` as its sole content card. The page itself should perform the client-side `user?.role === 'admin'`-style reviewer gate at the top (return `null`/redirect if not allow-listed — though the authoritative gate is always the backend's `requireMarketplaceReviewer`, this is UI-only convenience, matching `InstalledPluginsCard.tsx`'s own `if (!isAdmin) return null;` pattern at line 62). No sidebar/nav entry pattern needs to be touched per D-02 ("new small UI surface") unless planning decides a nav link is needed — if so, `apps/workspaces/src/components/layout/WorkspaceSidebar.tsx`'s `ITEMS`/`enabled_modules` filter pattern is the analog (not read in full here; grep `ITEMS: SidebarItem[]` in that file if a nav entry is added).

---

### `apps/workspaces/src/lib/api/plugins.api.ts` (extend)

**Analog:** itself, full file (103 lines)

**Types + thin-wrapper pattern** (lines 78-102):
```typescript
export const pluginsApi = {
  listAvailable: () => apiFetch<{ plugins: AvailablePlugin[] }>(BASE, 'GET'),
  install: async (pluginId: string, data: { version: string; confirmed_action_kinds: string[] }) => {
    const { install } = await apiFetch<{ install: RawInstallDetail }>(`${BASE}/${pluginId}/install`, 'POST', data);
    return { install: flattenInstallDetail(install) };
  },
  uninstall: (installId: string) => apiFetch<void>(`${BASE}/installs/${installId}`, 'DELETE'),
};
```
No class, no try/catch — thin `apiFetch<T>(url, method, body?)` wrappers only. New methods: `submitForReview(installId)`, `listReviewQueue()`, `approve(versionId)`, `reject(versionId, reason)`, `revoke(versionId, reason)`, `exportCatalog()`, `importCatalog(bundle)` — all following this exact shape, `BASE = '/api/v1/plugins'` constant reused (line 34).

---

### `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` (extend) or new `usePluginReview.ts`

**Analog:** itself, full file (76 lines)

**Query-key + hook pattern** (lines 1-27):
```typescript
'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { pluginsApi } from '@/lib/api/plugins.api';

const qk = ['plugins', 'installs'] as const;

export function useListInstalls() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk,
    queryFn: async () => (await pluginsApi.listInstalls()).installs,
    enabled: !!user?.company_id,
    staleTime: 1000 * 30,
  });
}
```
**Mutation pattern** (lines 53-58, `useUninstallPluginInstall`):
```typescript
export function useUninstallPluginInstall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (installId: string) => pluginsApi.uninstall(installId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
}
```
New hooks: `useSubmitForReview()` (mutation, invalidates `qk = ['plugins', 'installs']` since submission changes the install's badge state), `useReviewQueue()` (new query, key `['plugins', 'marketplace', 'queue']`, `enabled: !!user` — no `company_id` gate since this is cross-tenant), `useApproveVersion()`/`useRejectVersion()`/`useRevokeVersion()` (mutations invalidating the queue key), `useExportCatalog()`/`useImportCatalog()`. A separate `usePluginReview.ts` file (mirroring this file's own single-domain-hooks-per-file convention, e.g. how `useAi.ts` is separate from install-hooks) is the cleaner split if the reviewer-only hooks feel like a distinct concern from the existing installed-plugins hooks — either placement is consistent with the codebase.

---

## Shared Patterns

### Single-connection transaction shape (state-changing writes)
**Source:** `apps/api/src/domains/plugins/plugins.service.ts` lines 58-93 (`install()`), mirrored identically by `upgrade()` (283-360) and `uninstall()` (362-389)
**Apply to:** Any new service method that writes to more than one table in one logical operation (e.g. if approve/reject/revoke end up touching a review-log table in addition to `plugin_versions`)
```typescript
const client = await db.connect();
try {
  await client.query('BEGIN');
  // ... repository calls, all passed this same `client` ...
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```

### AppError with structured `code`/`details`
**Source:** `apps/api/src/core/errors/AppError.ts` (full file, 19 lines) + usage at `plugins.service.ts` lines 310-319
**Apply to:** Every new AppError throw where the frontend needs to branch programmatically (not on message text) — e.g. a `'reason_required'` code for D-04's reject/revoke validation, `'not_owner'` for the D-11 ownership check, `'already_reviewed'` for re-submission-of-non-draft attempts.
```typescript
throw new AppError(400, 'human message', 'machine_code', { extra: 'data' });
```

### Env allow-list parsing (comma-separated, request-time)
**Source:** `apps/api/src/core/config/cors.ts::getAllowedOrigins()` (full file, 43 lines)
**Apply to:** `apps/api/src/core/auth/marketplaceReviewer.ts::getReviewerAllowlist()`
```typescript
const raw = process.env.MARKETPLACE_REVIEWERS;
if (!raw) return [];
return raw.split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.length > 0);
```

### `requireCapability`-style middleware composition
**Source:** `apps/api/src/core/capabilities/index.ts` lines 150-174
**Apply to:** `requireMarketplaceReviewerMw` and `requireOnPremImport` — both small, single-purpose middlewares composed on a route (never one large conditional), each wrapping a throwing check in `try { ...; next(); } catch (error) { next(error); }`.

### Immutable-row-write discipline (PLG-02, carried forward)
**Source:** `apps/api/src/domains/plugins/plugins.repository.ts::insertVersion()` comment, lines 131-144
**Apply to:** All review-state transitions — `plugin_versions` rows are still never truly "edited" in the business sense; `status`/`reviewed_*`/`published_at` are lifecycle metadata columns updated via a single `UPDATE ... WHERE id = $1`, but the manifest/version identity fields (`plugin_id`, `version`, `manifest`, `declared_action_kinds`) must never be touched by any review-transition method (D-11's "permanent dead-end row" / no reopening).

### React Query key + mutation invalidation shape
**Source:** `apps/workspaces/src/lib/hooks/usePluginInstalls.ts` (full file, 76 lines)
**Apply to:** All new hooks in `usePluginInstalls.ts`/new `usePluginReview.ts` — `const qk = [...] as const`, `useQuery({ queryKey: qk, queryFn, enabled, staleTime })`, `useMutation({ mutationFn, onSuccess: () => qc.invalidateQueries({ queryKey: qk }) })`.

### `saas-card` admin-gated settings component shape
**Source:** `apps/workspaces/src/components/settings/InstalledPluginsCard.tsx` (full file, 306 lines)
**Apply to:** `MarketplaceReviewQueue.tsx` — `'use client'`, role/allow-list gate returning `null`, `saas-card` wrapper, `Loader2` loading spinner, per-row `rounded-xl border-2` card, amber two-button confirm panel for destructive/consent actions, `errMsg()` error-formatting helper reused verbatim.

## No Analog Found

None. Every file this phase touches is either a direct extension of the existing `plugins` domain (backend) or has a same-domain sibling component/page to model against (frontend). The one file with no *exact* precedent — `marketplaceReviewer.ts` — is fully covered by composing two existing, direct precedents (`cors.ts`'s env-list parsing + `capabilities/index.ts`'s middleware-wrapping shape), and RESEARCH.md already provides a complete drafted implementation consistent with both.

## Metadata

**Analog search scope:** `apps/api/src/domains/plugins/`, `apps/api/src/core/{auth,capabilities,config,errors}/`, `apps/api/src/domains/folders/` (integration test precedent), `apps/workspaces/src/{app/settings,components/settings,lib/{api,hooks}}/`, `database/migrations/031_plugins.sql`
**Files scanned:** plugins.repository.ts, plugins.service.ts, plugins.controller.ts, plugins.routes.ts, plugins.types.ts, dto/plugins.dto.ts, plugins.service.test.ts, request-context.ts, cors.ts, capabilities/index.ts, AppError.ts, folders.integration.test.ts, InstalledPluginsCard.tsx, plugins.api.ts, usePluginInstalls.ts, settings/page.tsx, 031_plugins.sql
**Pattern extraction date:** 2026-07-26
