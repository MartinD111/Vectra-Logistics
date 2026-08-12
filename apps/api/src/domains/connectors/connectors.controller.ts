import { Request, Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import { connectorsService } from './connectors.service';
import { ConnectionIdParamSchema, CreateConnectionSchema, ToggleConnectionSchema } from './dto/connectors.dto';
import type { ConnectionRow } from './connectors.types';

const APP_URL = process.env.WORKSPACES_APP_URL || 'http://localhost:3001';

// WR-01: shared guard for every handler that takes a connection id from the
// route — throws a clean 400 instead of letting a malformed id reach the
// repository and surface as an opaque Postgres "invalid input syntax for
// type uuid" 500.
function parseConnectionId(raw: string): string {
  const parsed = ConnectionIdParamSchema.safeParse(raw);
  if (!parsed.success) throw new AppError(400, 'Invalid connection id');
  return parsed.data;
}

// CR-02: strip the encrypted credential envelope and internal lock/audit
// metadata before any connection ever crosses the controller boundary.
// Matches apps/workspaces/src/lib/api/connectors.api.ts's ConnectionSummary
// shape, which already deliberately excludes these fields — this is what
// actually enforces that contract on the wire, not just the frontend
// comment.
function toPublicConnection(row: ConnectionRow) {
  const { credentials_json, granted_action_kinds, locked_at, locked_by, created_by, ...pub } = row;
  return pub;
}

export const oauthCallback = asyncHandler(async (req: Request, res: Response) => {
  const connectorId = 'gmail';
  const code = req.query.code as string | undefined;
  const state = req.query.state as string | undefined;

  if (!code || !state) {
    return res.redirect(`${APP_URL}/integrations?error=${connectorId}`);
  }

  try {
    await connectorsService.handleOAuthCallback(connectorId, code, state);
    res.redirect(`${APP_URL}/integrations?connected=${connectorId}`);
  } catch {
    res.redirect(`${APP_URL}/integrations?error=${connectorId}`);
  }
});

export const listCatalog = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const catalog = await connectorsService.listCatalog(requireRequestContext(req));
  const publicCatalog = catalog.map((entry) => ({
    definition: entry.definition,
    connection: entry.connection ? toPublicConnection(entry.connection) : null,
  }));
  res.json({ catalog: publicCatalog });
});

export const getConnectionDetail = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const id = parseConnectionId(req.params.id);
  const detail = await connectorsService.getConnectionDetail(requireRequestContext(req), id);
  res.json({ ...detail, connection: toPublicConnection(detail.connection) });
});

export const createConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const parsed = CreateConnectionSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const result = await connectorsService.connect(requireRequestContext(req), parsed.data.connector_id);

  if (result.mode === 'redirect') {
    res.status(200).json({ mode: 'redirect', authorizeUrl: result.authorizeUrl });
    return;
  }

  res.status(201).json({ mode: 'connected', connection: toPublicConnection(result.connection) });
});

export const disconnectConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const id = parseConnectionId(req.params.id);
  await connectorsService.disconnect(requireRequestContext(req), id);
  res.status(204).send();
});

export const toggleConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const id = parseConnectionId(req.params.id);
  const parsed = ToggleConnectionSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const connection = await connectorsService.setEnabled(requireRequestContext(req), id, parsed.data.enabled);
  res.json({ connection: toPublicConnection(connection) });
});

export const testConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const id = parseConnectionId(req.params.id);
  const connection = await connectorsService.testConnection(requireRequestContext(req), id);
  res.json({ connection: toPublicConnection(connection) });
});

export const listConnectionLogs = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const id = parseConnectionId(req.params.id);
  const rawLimit = Number(req.query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 10;
  const logs = await connectorsService.getLogs(requireRequestContext(req), id, limit);
  res.json({ logs });
});
