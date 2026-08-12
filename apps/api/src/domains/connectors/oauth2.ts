import { AppError } from '../../core/errors/AppError';
import { connectorsRepository } from './connectors.repository';

// Shared OAuth2 mechanics for any authorization-code + refresh-token
// connector (Outlook now via Plan 41-05, Gmail in Phase 42). Extracted from
// outlook.service.ts's previously hand-rolled, unlocked ensureFreshToken
// (Pitfall 10) so every connector reuses the same
// connectorsRepository.claimConnectionForRefresh atomic-UPDATE lock that
// connectors.service.ts's own ensureFreshToken already relies on for the Test
// Connector.

export interface OAuth2ProviderConfig {
  configured: boolean;
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string;
  /** e.g. Google's access_type/prompt; Microsoft's flow doesn't use this */
  extraAuthorizeParams?: Record<string, string>;
}

// Epoch-ms absolute expiry (expires_at), not a relative TTL — callers convert
// a provider's relative expires_in into an absolute timestamp once, here,
// so every downstream freshness check is a simple Date.now() comparison.
export interface OAuth2TokenCredentials {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  scope?: string;
}

interface RawTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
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

export async function exchangeCode(cfg: OAuth2ProviderConfig, code: string): Promise<OAuth2TokenCredentials> {
  const body = new URLSearchParams({
    client_id: cfg.clientId!,
    client_secret: cfg.clientSecret!,
    redirect_uri: cfg.redirectUri!,
    grant_type: 'authorization_code',
    code,
    scope: cfg.scopes,
  });
  const res = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) throw new AppError(502, 'Token exchange failed');
  const tok = (await res.json()) as RawTokenResponse;
  return {
    access_token: tok.access_token,
    refresh_token: tok.refresh_token,
    expires_at: tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined,
    scope: tok.scope,
  };
}

// Lock-guarded refresh (CONN-05/Pitfall-10 fix). Returns null whenever no
// refresh happened — either the token is still fresh, there's nothing to
// refresh with, or another caller already holds the lock — so callers can
// treat "null" uniformly as "keep using the credentials you already have."
export async function ensureFreshToken(
  cfg: OAuth2ProviderConfig,
  tenantId: string,
  connectionId: string,
  creds: OAuth2TokenCredentials,
  workerId: string,
  onRefreshed: (tok: OAuth2TokenCredentials) => Promise<void>,
): Promise<OAuth2TokenCredentials | null> {
  if (!creds.expires_at || creds.expires_at > Date.now() + 60_000) return null; // still fresh
  if (!creds.refresh_token || !cfg.configured) return null; // nothing to refresh with, or demo mode

  // Single atomic UPDATE, never a SELECT-then-UPDATE pair: db is a raw
  // pg.Pool, so each db.query() call implicitly commits its own transaction
  // — a row lock taken by a separate SELECT would already be released
  // before a second query's UPDATE could run, letting two concurrent
  // callers both pass the "is it locked" check and both refresh. Only one
  // of two racing callers can ever have claimConnectionForRefresh's UPDATE
  // match and return a row; the loser gets null here and returns without
  // touching the token, closing Pitfall 10's dead-token race.
  const locked = await connectorsRepository.claimConnectionForRefresh(tenantId, connectionId, workerId);
  if (locked === null) return null; // another refresh already in flight

  try {
    const body = new URLSearchParams({
      client_id: cfg.clientId!,
      client_secret: cfg.clientSecret!,
      redirect_uri: cfg.redirectUri!,
      grant_type: 'refresh_token',
      refresh_token: creds.refresh_token,
      scope: cfg.scopes,
    });
    const res = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new AppError(502, 'Token refresh failed');
    const tok = (await res.json()) as RawTokenResponse;
    const refreshed: OAuth2TokenCredentials = {
      access_token: tok.access_token,
      refresh_token: tok.refresh_token ?? creds.refresh_token,
      expires_at: tok.expires_in ? Date.now() + tok.expires_in * 1000 : undefined,
      scope: tok.scope ?? creds.scope,
    };
    // Deliberately called before finally's releaseLock runs, while the row
    // is still locked: lets the caller persist the merged, domain-specific
    // credential shape (e.g. Outlook's email/demo fields alongside the
    // token) before another claimant could win the lock and race a stale
    // read — a "release-then-persist" ordering would leave that race open.
    await onRefreshed(refreshed);
    return refreshed;
  } catch (err) {
    // CR-03 fix: pre-phase-41, a failed Outlook refresh never threw
    // (`if (!res.ok) return creds;`) — callers (getFreshAccessToken/
    // syncCalendar/syncEmails) carry an explicit "never throws" contract.
    // Mirrors connectors.service.ts's own private ensureFreshToken D-10
    // catch block, minus its extra getConnection re-fetch: this function's
    // return type is `OAuth2TokenCredentials | null`, and its only caller
    // (outlook.service.ts's wrapper) already treats `null` as "keep the
    // existing, possibly-stale creds" — the exact contract this restores.
    const message = (err as Error).message.slice(0, 2000);
    await connectorsRepository.insertLog({ tenantId, connectionId, kind: 'refresh', status: 'failed', errorText: message });
    await connectorsRepository.setStatus(tenantId, connectionId, 'needs_reauth', message);
    return null;
  } finally {
    await connectorsRepository.releaseLock(tenantId, connectionId);
  }
}
