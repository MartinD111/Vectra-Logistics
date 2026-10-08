import type { PoolClient } from 'pg';
import { db } from '../../core/db';
import type {
  ActionInvocationDetail,
  ActionInvocationRow,
  ActionInvocationStepRow,
  ActionInvocationStepStatus,
  ActionKind,
  InstalledActionGrantRow,
} from './actions.types';

class ActionsRepository {
  async createOrFindInvocation(client: PoolClient, input: {
    tenantId: string;
    actionKind: ActionKind;
    idempotencyKey: string;
    correlationId: string;
    eventId: string;
    triggerSource: string;
    inputRedacted: Record<string, unknown>;
    userId: string | null;
  }): Promise<{ invocation: ActionInvocationRow; created: boolean }> {
    const { rows } = await client.query<ActionInvocationRow>(
      `INSERT INTO action_invocations
         (tenant_id, action_kind, trigger_source, status, idempotency_key,
          correlation_id, event_id, input_redacted, created_by)
       VALUES ($1, $2, $3, 'queued', $4, $5, $6, $7, $8)
       ON CONFLICT (tenant_id, action_kind, idempotency_key) DO NOTHING
       RETURNING *`,
      [
        input.tenantId,
        input.actionKind,
        input.triggerSource,
        input.idempotencyKey,
        input.correlationId,
        input.eventId,
        JSON.stringify(input.inputRedacted),
        input.userId,
      ],
    );
    if (rows[0]) return { invocation: rows[0], created: true };

    const existing = await client.query<ActionInvocationRow>(
      `SELECT * FROM action_invocations
       WHERE tenant_id = $1 AND action_kind = $2 AND idempotency_key = $3`,
      [input.tenantId, input.actionKind, input.idempotencyKey],
    );
    const invocation = existing.rows[0];
    if (!invocation) {
      throw new Error('Action invocation idempotency lookup failed');
    }
    return { invocation, created: false };
  }

  async markRunning(client: PoolClient, id: string, tenantId: string): Promise<ActionInvocationRow> {
    const { rows } = await client.query<ActionInvocationRow>(
      `UPDATE action_invocations
       SET status = 'running',
           attempts = attempts + 1,
           started_at = COALESCE(started_at, NOW()),
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId],
    );
    return rows[0];
  }

  async markComplete(
    client: PoolClient,
    id: string,
    tenantId: string,
    status: 'succeeded' | 'failed',
    errorText: string | null,
    errorCode: string | null,
    errorDetails: Record<string, unknown> | null,
    outputRedacted: Record<string, unknown>,
  ): Promise<ActionInvocationRow> {
    const { rows } = await client.query<ActionInvocationRow>(
      `UPDATE action_invocations
       SET status = $3,
           completed_at = CASE WHEN $3 = 'succeeded' THEN NOW() ELSE completed_at END,
           failed_at = CASE WHEN $3 = 'failed' THEN NOW() ELSE failed_at END,
           error_text = $4,
           error_code = $5,
           error_details = $6,
           output_redacted = $7,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, tenantId, status, errorText, errorCode, JSON.stringify(errorDetails), JSON.stringify(outputRedacted)],
    );
    return rows[0];
  }

  async insertStep(client: PoolClient, input: {
    tenantId: string;
    actionInvocationId: string;
    actionKind: ActionKind;
    stepOrder: number;
    status: ActionInvocationStepStatus;
    attempts: number;
    errorText?: string | null;
    outputRedacted?: Record<string, unknown>;
  }): Promise<ActionInvocationStepRow> {
    const { rows } = await client.query<ActionInvocationStepRow>(
      `INSERT INTO action_invocation_steps
         (tenant_id, action_invocation_id, action_kind, step_order, status, attempts,
          started_at, completed_at, failed_at, error_text, output_redacted)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(),
               CASE WHEN $5 = 'succeeded' THEN NOW() ELSE NULL END,
               CASE WHEN $5 = 'failed' THEN NOW() ELSE NULL END,
               $7, $8)
       RETURNING *`,
      [
        input.tenantId,
        input.actionInvocationId,
        input.actionKind,
        input.stepOrder,
        input.status,
        input.attempts,
        input.errorText ?? null,
        JSON.stringify(input.outputRedacted ?? {}),
      ],
    );
    return rows[0];
  }

  async invocationDetail(id: string, tenantId: string): Promise<ActionInvocationDetail | null> {
    const invocationResult = await db.query<ActionInvocationRow>(
      `SELECT * FROM action_invocations WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId],
    );
    const invocation = invocationResult.rows[0];
    if (!invocation) return null;

    const stepResult = await db.query<ActionInvocationStepRow>(
      `SELECT * FROM action_invocation_steps
       WHERE action_invocation_id = $1 AND tenant_id = $2
       ORDER BY step_order ASC`,
      [id, tenantId],
    );
    return { invocation, steps: stepResult.rows };
  }

  async findGrant(tenantId: string, actionKind: ActionKind): Promise<InstalledActionGrantRow | null> {
    const { rows } = await db.query<InstalledActionGrantRow>(
      `SELECT * FROM installed_action_grants WHERE tenant_id = $1 AND action_kind = $2`,
      [tenantId, actionKind],
    );
    return rows[0] ?? null;
  }

  // Resolves a tenant's plugin_installs row from the manifest's stable string
  // plugin id (031_plugins.sql). Returns null when the tenant has no install
  // for that plugin — the caller (actions.service.ts::invoke()) treats that
  // as a 403, never as "no scoping needed".
  async resolvePluginInstallId(tenantId: string, pluginId: string): Promise<string | null> {
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM plugin_installs WHERE tenant_id = $1 AND plugin_id = $2`,
      [tenantId, pluginId],
    );
    return rows[0]?.id ?? null;
  }

  // Install-scoped grant lookup extending installed_action_grants (never a
  // parallel table). pluginInstallId === null resolves the legacy/system
  // caller shape via IS NOT DISTINCT FROM, matching a plugin_install_id IS
  // NULL grant row.
  async findGrantForInvocation(
    tenantId: string,
    actionKind: ActionKind,
    pluginInstallId: string | null,
  ): Promise<InstalledActionGrantRow | null> {
    const { rows } = await db.query<InstalledActionGrantRow>(
      `SELECT * FROM installed_action_grants
       WHERE tenant_id = $1 AND action_kind = $2 AND plugin_install_id IS NOT DISTINCT FROM $3`,
      [tenantId, actionKind, pluginInstallId],
    );
    return rows[0] ?? null;
  }

  async createGrant(input: {
    tenantId: string;
    actionKind: ActionKind;
    grantedBy: string | null;
  }): Promise<InstalledActionGrantRow> {
    const { rows } = await db.query<InstalledActionGrantRow>(
      `INSERT INTO installed_action_grants (tenant_id, action_kind, granted_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, plugin_install_id, action_kind) DO UPDATE SET granted_by = EXCLUDED.granted_by
       RETURNING *`,
      [input.tenantId, input.actionKind, input.grantedBy],
    );
    return rows[0];
  }

  async listGrants(tenantId: string): Promise<InstalledActionGrantRow[]> {
    const { rows } = await db.query<InstalledActionGrantRow>(
      `SELECT * FROM installed_action_grants WHERE tenant_id = $1 ORDER BY created_at DESC`,
      [tenantId],
    );
    return rows;
  }
}

export const actionsRepository = new ActionsRepository();
