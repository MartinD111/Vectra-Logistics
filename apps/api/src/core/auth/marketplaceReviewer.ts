import { Response, NextFunction } from 'express';
import { db } from '../db';
import { AppError } from '../errors/AppError';
import { requireRequestContext, type RequestContext, type RequestWithContext } from './request-context';

// ── Marketplace reviewer allow-list (D-01) ─────────────────────────────────
//
// Deliberately NOT modeled as a `CapabilityName` routed through
// `capabilityService`. That system reasons entirely about "does this user
// have a role within `ctx.companyId`" (the CURRENT company) — a marketplace
// reviewer's authority is cross-tenant and orthogonal to company membership.
// D-01 explicitly rejects introducing a new `is_platform_admin` role; this
// is a fully separate, env-configured allow-list of operator emails.
//
// Identity is resolved server-side via a DB lookup of the authenticated
// user's id (`RequestUser`/the JWT payload carries no `email` field today),
// never from a client-supplied claim.

/**
 * Resolve the marketplace reviewer allow-list from `MARKETPLACE_REVIEWERS`
 * (comma-separated emails). Read lazily inside the function body — never at
 * module scope — so this module is safe to import before `dotenv.config()`
 * runs (matches `cors.ts`'s `getAllowedOrigins()` convention).
 *
 * Returns `[]` when unset. An empty allow-list means "review is not
 * configured" and must fail closed, never fail open.
 */
export function getReviewerAllowlist(): string[] {
  const raw = process.env.MARKETPLACE_REVIEWERS;
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/**
 * Assert the authenticated user in `ctx` is an allow-listed marketplace
 * reviewer. Resolves the user's email via a DB lookup keyed on
 * `ctx.user.id` — never reads an email off `ctx`/the JWT, since
 * `RequestUser` carries no such field.
 *
 * Returns the resolved, lowercase-normalized email on success so callers
 * (Plan 39-05's service layer) can persist it as `reviewed_by_email`
 * without a second DB round-trip.
 */
export async function requireMarketplaceReviewer(ctx: RequestContext): Promise<string> {
  if (!ctx.user) {
    throw new AppError(401, 'Unauthorized');
  }

  const allowlist = getReviewerAllowlist();
  if (allowlist.length === 0) {
    // Fail closed: an unset/empty allow-list must never fall through to
    // "allow everyone" — and must never even query the database.
    throw new AppError(403, 'Marketplace review is not configured (MARKETPLACE_REVIEWERS unset)');
  }

  const { rows } = await db.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [ctx.user.id]);
  const email = rows[0]?.email?.trim().toLowerCase();

  if (!email || !allowlist.includes(email)) {
    throw new AppError(403, 'Forbidden: not an authorized marketplace reviewer');
  }

  return email;
}

/**
 * Express middleware wrapper around `requireMarketplaceReviewer`. Mirrors
 * `requireCapability`'s try/catch → `next(error)` shape, with an `await`
 * for the inner async check.
 */
export function requireMarketplaceReviewerMw(req: RequestWithContext, _res: Response, next: NextFunction): void {
  (async () => {
    try {
      const ctx = requireRequestContext(req);
      await requireMarketplaceReviewer(ctx);
      next();
    } catch (error) {
      next(error);
    }
  })();
}
