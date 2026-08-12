import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../core/config/secrets';
import { AppError } from '../../core/errors/AppError';
import { recordEvent } from '../../core/events/activityLog';
import { decryptSecret, encryptSecret } from '../../core/crypto/secretBox';
import { requireCompanyId, requireUserId, type RequestContext } from '../../core/auth/request-context';
import { connectorsRepository } from './connectors.repository';
import {
  beginAuthorize,
  exchangeCode,
  ensureFreshToken as oauthEnsureFreshToken,
  type OAuth2ProviderConfig,
  type OAuth2TokenCredentials,
} from './oauth2';
import type {
  ConnectionCredentials,
  ConnectionDetail,
  ConnectionLogRow,
  ConnectionRow,
  ConnectionStatus,
  ConnectorCatalogEntry,
  ConnectorDefinitionRow,
} from './connectors.types';

// Stagger between claimed connections in a health-check sweep, mirroring
// telematics.worker.ts's sweepCompany STAGGER_MS idiom.
const HEALTH_CHECK_STAGGER_MS = 250;

interface OAuthState {
  connectorId: string;
  companyId: string;
  userId: string | null;
}

function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret && redirectUri),
  };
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
    extraAuthorizeParams: {
      access_type: 'offline',
      prompt: 'consent',
    },
  };
}

// D-03: every connector in this phase's catalog is fully simulated — no real
// network call. Fresh access/refresh tokens are random strings, never
// exchanged with a real provider. This is the in-process equivalent of
// outlook.service.ts's demo-mode credential shape.
function simulateCredentials(scope: string): ConnectionCredentials {
  return {
    demo: true,
    access_token: `demo_at_${randomUUID()}`,
    refresh_token: `demo_rt_${randomUUID()}`,
    expires_at: Date.now() + 3600_000,
    scope,
  };
}

class ConnectorsService {
  private async fetchGmailProfile(accessToken: string): Promise<boolean> {
    try {
      const res = await fetch('https://www.googleapis.com/gmail/v1/users/me/profile', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async connectSimulated(
    tenantId: string,
    userId: string | null,
    connectorId: string,
    definition: ConnectorDefinitionRow,
    scope: string,
  ): Promise<ConnectionRow> {
    const creds = simulateCredentials(scope);
    const encrypted = encryptSecret(JSON.stringify(creds), 'default', 1);
    const connection = await connectorsRepository.upsertConnection(tenantId, connectorId, {
      status: 'connected',
      credentialsJson: encrypted,
      connectedAt: new Date(),
      grantedActionKinds: definition.declared_action_kinds,
    });

    await connectorsRepository.insertLog({
      tenantId, connectionId: connection.id, kind: 'connect', status: 'succeeded',
    });
    await recordEvent({
      tenantId, actorId: userId, verb: 'connector.connected', objectType: 'connection',
      objectId: connection.id, payload: { connector_id: connectorId, demo: true },
    });
    return connection;
  }

  private async gmailProbeOk(connection: ConnectionRow): Promise<boolean> {
    let creds: ConnectionCredentials;
    try {
      creds = connection.credentials_json
        ? (JSON.parse(decryptSecret(connection.credentials_json)) as ConnectionCredentials)
        : { demo: true };
    } catch {
      creds = { demo: true };
    }
    return creds.demo === true ? true : await this.fetchGmailProfile(creds.access_token ?? '');
  }

  // No capability check here — mirrors outlook.service.ts's getStatus: any
  // authenticated company user can view connector/connection status.
  async listCatalog(ctx: RequestContext): Promise<ConnectorCatalogEntry[]> {
    const tenantId = requireCompanyId(ctx);
    return connectorsRepository.listCatalogForTenant(tenantId);
  }

  async getConnectionDetail(ctx: RequestContext, id: string): Promise<ConnectionDetail> {
    const tenantId = requireCompanyId(ctx);
    const connection = await connectorsRepository.getConnection(tenantId, id);
    if (!connection) throw new AppError(404, 'Connection not found');
    const definition = await connectorsRepository.getDefinition(connection.connector_id);
    if (!definition) throw new AppError(404, 'Connector not found in catalog');
    const latest_log = await connectorsRepository.latestLog(tenantId, id);
    return { connection, definition, latest_log };
  }

  async connect(
    ctx: RequestContext,
    connectorId: string,
  ): Promise<{ mode: 'connected'; connection: ConnectionRow } | { mode: 'redirect'; authorizeUrl: string }> {
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const definition = await connectorsRepository.getDefinition(connectorId);
    if (!definition) throw new AppError(404, 'Connector not found in catalog');

    if (definition.demo_only) {
      const connection = await this.connectSimulated(tenantId, userId, connectorId, definition, 'test.read test.write');
      return { mode: 'connected', connection };
    }

    if (connectorId === 'gmail') {
      const cfg = googleConfig();
      if (!cfg.configured) {
        const connection = await this.connectSimulated(
          tenantId,
          userId,
          'gmail',
          definition,
          'https://www.googleapis.com/auth/gmail.readonly',
        );
        return { mode: 'connected', connection };
      }

      const state = jwt.sign(
        { connectorId: 'gmail', companyId: tenantId, userId } as OAuthState,
        getJwtSecret(),
        { expiresIn: '10m' },
      );
      const authorizeUrl = await beginAuthorize(toGoogleOAuth2Config(cfg), state);
      return { mode: 'redirect', authorizeUrl };
    }

    throw new AppError(404, 'Connector not found in catalog');
  }

  async handleOAuthCallback(connectorId: string, code: string, state: string): Promise<void> {
    let parsed: OAuthState;
    try {
      parsed = jwt.verify(state, getJwtSecret()) as OAuthState;
    } catch {
      throw new AppError(400, 'Invalid or expired OAuth state');
    }
    if (parsed.connectorId !== connectorId) {
      throw new AppError(400, 'OAuth state does not match connector');
    }
    if (connectorId !== 'gmail') {
      throw new AppError(404, 'Connector not found in catalog');
    }

    const definition = await connectorsRepository.getDefinition('gmail');
    if (!definition) throw new AppError(404, 'Connector not found in catalog');

    const tok = await exchangeCode(toGoogleOAuth2Config(googleConfig()), code);

    // Best-effort profile fetch
    await this.fetchGmailProfile(tok.access_token!).catch(() => false);

    const creds: ConnectionCredentials = {
      demo: false,
      access_token: tok.access_token,
      refresh_token: tok.refresh_token,
      expires_at: tok.expires_at,
      scope: tok.scope,
    };
    const encrypted = encryptSecret(JSON.stringify(creds), 'default', 1);

    const connection = await connectorsRepository.upsertConnection(parsed.companyId, 'gmail', {
      status: 'connected',
      credentialsJson: encrypted,
      connectedAt: new Date(),
      grantedActionKinds: definition.declared_action_kinds,
    });

    await connectorsRepository.insertLog({
      tenantId: parsed.companyId,
      connectionId: connection.id,
      kind: 'connect',
      status: 'succeeded',
    });
    await recordEvent({
      tenantId: parsed.companyId,
      actorId: parsed.userId,
      verb: 'connector.connected',
      objectType: 'connection',
      objectId: connection.id,
      payload: { connector_id: 'gmail', demo: false },
    });
  }

  async disconnect(ctx: RequestContext, id: string): Promise<void> {
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const connection = await connectorsRepository.getConnection(tenantId, id);
    if (!connection) throw new AppError(404, 'Connection not found');

    await connectorsRepository.disconnectConnection(tenantId, id);
    await connectorsRepository.insertLog({
      tenantId, connectionId: id, kind: 'disconnect', status: 'succeeded',
    });
    await recordEvent({
      tenantId, actorId: userId, verb: 'connector.disconnected', objectType: 'connection',
      objectId: id, payload: { connector_id: connection.connector_id },
    });
  }

  // Per D-09: enable/disable is a lightweight toggle, distinct from
  // connect/disconnect. It never touches credentials_json and never inserts
  // a connection_logs row — doing either here would conflate a UI
  // preference flip with a real connection lifecycle event. Toggling off
  // also structurally pauses the background health check via
  // connections_health_due_idx's WHERE enabled = true filter (Plan
  // 40-01/40-02) — no extra flag or logic needed here for that.
  async setEnabled(ctx: RequestContext, id: string, enabled: boolean): Promise<ConnectionRow> {
    const tenantId = requireCompanyId(ctx);
    const existing = await connectorsRepository.getConnection(tenantId, id);
    if (!existing) throw new AppError(404, 'Connection not found');
    const updated = await connectorsRepository.setEnabled(tenantId, id, enabled);
    if (!updated) throw new AppError(404, 'Connection not found');
    return updated;
  }

  // CONN-05: the row-level-lock-guarded refresh path shared by
  // testConnection (on-demand) and runHealthCheckSweep/healthCheckOne
  // (scheduled) — see connectors.repository.ts's claimConnectionForRefresh
  // doc comment for why the claim must be a single atomic UPDATE, not a
  // SELECT-then-UPDATE pair.
  //
  // alreadyLocked=true is used only by healthCheckOne: the scheduled sweep
  // already holds this row's lock via claimDueConnectionsForHealthCheck's
  // own FOR UPDATE SKIP LOCKED batch claim (locked_at/locked_by set moments
  // earlier in the SAME sweep). Re-attempting claimConnectionForRefresh
  // there would always fail its own freshness check (locked_at isn't stale
  // yet) and wrongly skip a refresh that is actually due. testConnection's
  // on-demand path (alreadyLocked left false) still goes through the real
  // single-row claim, so two concurrent on-demand testers racing the same
  // connection remain correctly guarded against a double refresh.
  private async ensureFreshToken(
    tenantId: string,
    connection: ConnectionRow,
    workerId: string,
    alreadyLocked = false,
  ): Promise<ConnectionRow> {
    let creds: ConnectionCredentials;
    // WR-02: distinct from "no credentials at all" (legitimately { demo: true },
    // no expires_at) — an actual decrypt/parse failure (key rotation without
    // re-encryption, corrupted envelope) must never be silently treated as
    // "fresh forever." Log it and fall through to the refresh-now path below
    // instead of early-returning.
    let decryptFailed = false;
    try {
      creds = connection.credentials_json
        ? (JSON.parse(decryptSecret(connection.credentials_json)) as ConnectionCredentials)
        : { demo: true };
    } catch (err) {
      console.error('[Connectors] failed to decrypt credentials for', connection.id, err);
      decryptFailed = true;
      creds = { demo: true };
    }

    const isRealGmail = connection.connector_id === 'gmail' && creds.demo !== true;

    // D-03's simulateCredentials is Test-Connector-only; a non-demo
    // connector (Outlook, Phase 41 — see connectors.repository.ts's
    // demo_only-scoped claim query) has no generic simulated-refresh
    // implementation this phase — its own domain service owns its real
    // refresh via connectors/oauth2.ts. Real Gmail handles its own refresh below.
    const definition = await connectorsRepository.getDefinition(connection.connector_id);
    if (!definition?.demo_only && !isRealGmail) {
      return connection;
    }

    if (!decryptFailed && (!creds.expires_at || creds.expires_at > Date.now() + 60_000)) {
      return connection; // still fresh
    }

    if (isRealGmail) {
      if (alreadyLocked) {
        await connectorsRepository.releaseLock(tenantId, connection.id);
      }
      const refreshed = await oauthEnsureFreshToken(
        toGoogleOAuth2Config(googleConfig()),
        tenantId,
        connection.id,
        creds as OAuth2TokenCredentials,
        workerId,
        async (tok) => {
          const merged: ConnectionCredentials = { ...creds, ...tok, demo: false };
          await connectorsRepository.updateCredentials(
            tenantId,
            connection.id,
            encryptSecret(JSON.stringify(merged), 'default', 1),
          );
        },
      );
      if (refreshed) {
        await connectorsRepository.insertLog({
          tenantId, connectionId: connection.id, kind: 'refresh', status: 'succeeded',
        });
        const nextHealthCheckAt = new Date(Date.now() + 5 * 60_000 + Math.floor(Math.random() * 60_000));
        await connectorsRepository.completeHealthCheck(tenantId, connection.id, 'connected', nextHealthCheckAt, null);
      }
      const updated = await connectorsRepository.getConnection(tenantId, connection.id);
      return updated ?? connection;
    }

    if (!alreadyLocked) {
      const locked = await connectorsRepository.claimConnectionForRefresh(tenantId, connection.id, workerId);
      if (locked === null) {
        return connection; // another refresh already in flight — do not double-refresh
      }
    }

    try {
      const refreshed = simulateCredentials(creds.scope ?? 'test.read test.write');
      const encrypted = encryptSecret(JSON.stringify(refreshed), 'default', 1);
      await connectorsRepository.updateCredentials(tenantId, connection.id, encrypted);
      await connectorsRepository.insertLog({
        tenantId, connectionId: connection.id, kind: 'refresh', status: 'succeeded',
      });
      const nextHealthCheckAt = new Date(Date.now() + 5 * 60_000 + Math.floor(Math.random() * 60_000));
      await connectorsRepository.completeHealthCheck(tenantId, connection.id, 'connected', nextHealthCheckAt, null);
      const updated = await connectorsRepository.getConnection(tenantId, connection.id);
      return updated ?? connection;
    } catch (err) {
      // D-10: a refresh attempt that itself fails flips to 'needs_reauth',
      // distinct from the "not yet expired" early-return path above.
      const message = (err as Error).message.slice(0, 2000);
      await connectorsRepository.insertLog({
        tenantId, connectionId: connection.id, kind: 'refresh', status: 'failed', errorText: message,
      });
      await connectorsRepository.setStatus(tenantId, connection.id, 'needs_reauth', message);
      await connectorsRepository.releaseLock(tenantId, connection.id);
      const updated = await connectorsRepository.getConnection(tenantId, connection.id);
      return updated ?? connection;
    }
  }

  // CONN-03 on-demand path. Routes through the same ensureFreshToken lock
  // guard the scheduled sweep uses.
  async testConnection(ctx: RequestContext, id: string): Promise<ConnectionRow> {
    const tenantId = requireCompanyId(ctx);
    const connection = await connectorsRepository.getConnection(tenantId, id);
    if (!connection) throw new AppError(404, 'Connection not found');
    const statusBeforeProbe = connection.status;

    const refreshed = await this.ensureFreshToken(tenantId, connection, 'on-demand-test');

    if (connection.connector_id === 'gmail') {
      const ok = await this.gmailProbeOk(refreshed);
      if (ok) {
        await connectorsRepository.insertLog({
          tenantId, connectionId: id, kind: 'health_check', status: 'succeeded',
        });
        if (
          (statusBeforeProbe === 'error' || statusBeforeProbe === 'needs_reauth') &&
          refreshed.status !== 'needs_reauth'
        ) {
          const cleared = await connectorsRepository.setStatus(tenantId, id, 'connected', null);
          if (cleared) return cleared;
        }
        return refreshed;
      } else {
        await connectorsRepository.insertLog({
          tenantId, connectionId: id, kind: 'health_check', status: 'failed', errorText: 'Gmail profile probe failed',
        });
        const updated = await connectorsRepository.setStatus(tenantId, id, 'needs_reauth', 'Gmail profile probe failed');
        return updated ?? refreshed;
      }
    }

    // Non-demo connectors (Outlook, Phase 41) have no generic probe
    // implementation this phase — logging a fake 'succeeded' health_check or
    // clearing an error status here would claim a verification that never
    // happened. Real connectors own their own real health-check/status logic
    // in their own domain service (see Plan 41-05 for Outlook). This mirrors
    // ensureFreshToken's own guard but is a separate check because this
    // log-write/status-clear logic runs AFTER ensureFreshToken returns, not
    // inside it.
    const definition = await connectorsRepository.getDefinition(connection.connector_id);
    if (!definition?.demo_only) {
      return refreshed;
    }

    // D-03: health probe always succeeds for the Test Connector — no real
    // network call.
    await connectorsRepository.insertLog({
      tenantId, connectionId: id, kind: 'health_check', status: 'succeeded',
    });

    // If the connection was previously error/needs_reauth and the probe
    // (including any refresh attempt above) didn't itself just fail, clear
    // it back to connected.
    if (
      (statusBeforeProbe === 'error' || statusBeforeProbe === 'needs_reauth') &&
      refreshed.status !== 'needs_reauth'
    ) {
      const cleared = await connectorsRepository.setStatus(tenantId, id, 'connected', null);
      if (cleared) return cleared;
    }

    return refreshed;
  }

  // CONN-03 scheduled path, called only by connectorHealthCheck.worker.ts
  // (Plan 40-05).
  async runHealthCheckSweep(
    workerId: string,
    limit = 25,
  ): Promise<{ claimed: number; succeeded: number; failed: number }> {
    const claimed = await connectorsRepository.claimDueConnectionsForHealthCheck(workerId, limit);
    const results = await Promise.allSettled(
      claimed.map((connection, index) => this.healthCheckOne(connection, index, workerId)),
    );
    const succeeded = results.filter((r) => r.status === 'fulfilled' && r.value === true).length;
    return { claimed: claimed.length, succeeded, failed: claimed.length - succeeded };
  }

  // Staggered by index * HEALTH_CHECK_STAGGER_MS (mirrors
  // telematics.worker.ts's sweepCompany) and fully isolated per connection —
  // a thrown error here can never wedge this connection's lock past the
  // sweep (T-40-11) or abort sibling connections in the same
  // Promise.allSettled batch.
  private async healthCheckOne(connection: ConnectionRow, index: number, workerId: string): Promise<boolean> {
    if (index > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, index * HEALTH_CHECK_STAGGER_MS));
    }

    // CR-01 defense in depth: claimDueConnectionsForHealthCheck already
    // excludes status = 'disconnected', but a row can only ever have real
    // credentials to refresh/probe when credentials_json is set. Never
    // infer 'connected' for a credential-less row just because
    // ensureFreshToken's "no expiry -> still fresh" branch returns the
    // connection unmodified.
    if (connection.credentials_json === null) {
      await connectorsRepository.releaseLock(connection.tenant_id, connection.id);
      return false;
    }

    try {
      // alreadyLocked=true: this row is already locked by this sweep's own
      // claimDueConnectionsForHealthCheck batch claim above — see
      // ensureFreshToken's doc comment for why it must not re-attempt
      // claimConnectionForRefresh here.
      const refreshed = await this.ensureFreshToken(connection.tenant_id, connection, workerId, true);
      let resultStatus: ConnectionStatus = refreshed.status === 'needs_reauth' ? 'needs_reauth' : 'connected';
      let errorText = resultStatus === 'needs_reauth' ? refreshed.last_error : null;

      if (connection.connector_id === 'gmail' && resultStatus !== 'needs_reauth') {
        const ok = await this.gmailProbeOk(refreshed);
        if (!ok) {
          resultStatus = 'needs_reauth';
          errorText = 'Gmail profile probe failed';
        }
      }

      const nextHealthCheckAt = new Date(Date.now() + 5 * 60_000 + Math.floor(Math.random() * 60_000));

      await connectorsRepository.completeHealthCheck(
        connection.tenant_id, connection.id, resultStatus, nextHealthCheckAt, errorText,
      );
      await connectorsRepository.insertLog({
        tenantId: connection.tenant_id,
        connectionId: connection.id,
        kind: 'health_check',
        status: resultStatus === 'needs_reauth' ? 'failed' : 'succeeded',
        errorText,
      });
      return resultStatus !== 'needs_reauth';
    } catch (err) {
      console.error('[Connectors] health check failed for connection', connection.id, err);
      await connectorsRepository.releaseLock(connection.tenant_id, connection.id);
      return false;
    }
  }

  async getLogs(ctx: RequestContext, id: string, limit = 10): Promise<ConnectionLogRow[]> {
    const tenantId = requireCompanyId(ctx);
    const connection = await connectorsRepository.getConnection(tenantId, id);
    if (!connection) throw new AppError(404, 'Connection not found');
    return connectorsRepository.listLogs(tenantId, id, limit);
  }

  // CONN-06 entry point, called from actions.handlers.ts's
  // ACTION_HANDLERS['action.connector.invoke']. This connection-scoped grant
  // check is independent of and in addition to actions.service.ts::invoke()'s
  // tenant-wide installed_action_grants check — a tenant with the coarse
  // grant still cannot invoke a specific connection that hasn't itself been
  // granted that action (T-40-08).
  async invokeConnectorAction(
    ctx: RequestContext,
    connectorId: string,
    operation: string,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const tenantId = requireCompanyId(ctx);
    const connection = await connectorsRepository.findConnectionByConnector(tenantId, connectorId);
    if (!connection) throw new AppError(404, `No connection for connector: ${connectorId}`);
    if (!connection.enabled) throw new AppError(403, 'Connection is disabled');
    if (connection.status !== 'connected') throw new AppError(403, 'Connection is not connected');
    if (!connection.granted_action_kinds.includes('action.connector.invoke')) {
      throw new AppError(403, 'Connector is not granted action.connector.invoke');
    }

    await connectorsRepository.insertLog({
      tenantId, connectionId: connection.id, kind: 'invoke', status: 'succeeded',
    });

    // D-03: the Test Connector has no real backend — simulate the operation.
    return { operation, payload, simulated: true };
  }
}

export const connectorsService = new ConnectorsService();

