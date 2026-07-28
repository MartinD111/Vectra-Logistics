import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import { connectorsService } from './connectors.service';
import { CreateConnectionSchema, ToggleConnectionSchema } from './dto/connectors.dto';

export const listCatalog = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const catalog = await connectorsService.listCatalog(requireRequestContext(req));
  res.json({ catalog });
});

export const getConnectionDetail = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await connectorsService.getConnectionDetail(requireRequestContext(req), req.params.id);
  res.json(detail);
});

export const createConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const parsed = CreateConnectionSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const connection = await connectorsService.connect(requireRequestContext(req), parsed.data.connector_id);
  res.status(201).json({ connection });
});

export const disconnectConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  await connectorsService.disconnect(requireRequestContext(req), req.params.id);
  res.status(204).send();
});

export const toggleConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const parsed = ToggleConnectionSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0]?.message ?? 'Invalid request');
  const connection = await connectorsService.setEnabled(requireRequestContext(req), req.params.id, parsed.data.enabled);
  res.json({ connection });
});

export const testConnection = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const connection = await connectorsService.testConnection(requireRequestContext(req), req.params.id);
  res.json({ connection });
});

export const listConnectionLogs = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const limit = req.query.limit ? Number(req.query.limit) : 10;
  const logs = await connectorsService.getLogs(requireRequestContext(req), req.params.id, limit);
  res.json({ logs });
});
