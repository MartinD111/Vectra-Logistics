import { randomUUID } from 'crypto';
import { AppError } from '../../core/errors/AppError';
import { recordEvent } from '../../core/events/activityLog';
import { decryptSecret, encryptSecret } from '../../core/crypto/secretBox';
import { requireCompanyId, requireUserId, type RequestContext } from '../../core/auth/request-context';
import { connectorsRepository } from './connectors.repository';
import type {
  ConnectionCredentials,
  ConnectionDetail,
  ConnectionLogRow,
  ConnectionRow,
  ConnectorCatalogEntry,
} from './connectors.types';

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

  // D-03: simulates a full OAuth2 token issuance in-process (no real network
  // call) for demo-only connectors (the Test Connector). A future real
  // connector (Phase 41/42) adds a `cfg.configured` branch here, mirroring
  // outlook.service.ts's msConfig() gate, instead of always taking this
  // simulated path.
  async connect(ctx: RequestContext, connectorId: string): Promise<ConnectionRow> {
    const tenantId = requireCompanyId(ctx);
    const userId = requireUserId(ctx);
    const definition = await connectorsRepository.getDefinition(connectorId);
    if (!definition) throw new AppError(404, 'Connector not found in catalog');
    if (!definition.demo_only) {
      // Only demo_only connectors have real connect behavior implemented
      // this phase — do not silently no-op for anything else.
      throw new AppError(404, 'Connector not found in catalog');
    }

    const creds = simulateCredentials('test.read test.write');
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
    try {
      creds = connection.credentials_json
        ? (JSON.parse(decryptSecret(connection.credentials_json)) as ConnectionCredentials)
        : { demo: true };
    } catch {
      creds = { demo: true };
    }

    if (!creds.expires_at || creds.expires_at > Date.now() + 60_000) {
      return connection; // still fresh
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
}

export const connectorsService = new ConnectorsService();
