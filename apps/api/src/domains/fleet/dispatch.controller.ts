import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { dispatchService } from './dispatch.service';
import { dispatchPlanningService } from './dispatch-planning.service';
import {
  AssignEquipmentSchema,
  ReportExceptionSchema,
  CreateWebhookSubscriptionSchema,
  UpdateWebhookSubscriptionSchema,
} from './dto/dispatch.dto';

const requireCompany = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};

export const reorderStopsHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const { stop_ids } = req.body;
  const result = await dispatchPlanningService.reorderStops(companyId, loadId, stop_ids, req.user?.id ?? null);
  res.status(200).json(result);
});

export const attachShipmentHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const load = await dispatchPlanningService.attachShipment(requireCompany(req), req.params.loadId, req.params.shipmentId, req.user?.id ?? null);
  res.json({ load });
});

export const detachShipmentHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const load = await dispatchPlanningService.detachShipment(requireCompany(req), req.params.loadId, req.params.shipmentId, req.user?.id ?? null);
  res.json({ load });
});

export const addDispatchStopHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const stop = await dispatchPlanningService.addStop(requireCompany(req), req.params.loadId, req.body, req.user?.id ?? null);
  res.status(201).json({ stop });
});

export const deleteDispatchStopHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  res.json(await dispatchPlanningService.deleteStop(requireCompany(req), req.params.loadId, req.params.stopId, req.user?.id ?? null));
});

export const updateStopStatusHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { stopId } = req.params;
  const { status, manual_override } = req.body;
  const result = await dispatchService.updateStopStatus(
    companyId,
    stopId,
    status,
    manual_override !== false,
  );
  res.status(200).json({ stop: result });
});

export const transitionLoadStatusHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const { status, note } = req.body;
  const result = await dispatchService.transitionLoadStatus(
    companyId,
    loadId,
    status,
    note,
    req.user?.id,
  );
  res.status(200).json({ load: result });
});

export const assignEquipmentHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const parsed = AssignEquipmentSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid assignment payload');
  }
  const result = await dispatchService.assignEquipmentAndDriver(
    companyId,
    loadId,
    parsed.data,
    req.user?.id,
  );
  res.status(200).json(result);
});

export const reportExceptionHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const parsed = ReportExceptionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid exception payload');
  }
  const result = await dispatchService.reportException(
    companyId,
    loadId,
    parsed.data,
    req.user?.id,
  );
  res.status(200).json(result);
});

export const listWebhooksHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const webhooks = await dispatchService.listWebhookSubscriptions(companyId);
  res.status(200).json({ webhooks });
});

export const createWebhookHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const parsed = CreateWebhookSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid webhook payload');
  }
  const webhook = await dispatchService.createWebhookSubscription(companyId, parsed.data);
  res.status(201).json({ webhook });
});

export const updateWebhookHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { id } = req.params;
  const parsed = UpdateWebhookSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0]?.message || 'Invalid webhook update payload');
  }
  const webhook = await dispatchService.updateWebhookSubscription(companyId, id, parsed.data);
  res.status(200).json({ webhook });
});

export const deleteWebhookHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { id } = req.params;
  await dispatchService.deleteWebhookSubscription(companyId, id);
  res.status(200).json({ success: true });
});

export const listWebhookLogsHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const subscriptionId = req.query.subscription_id as string | undefined;
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
  const logs = await dispatchService.listWebhookDeliveryLogs(companyId, subscriptionId, limit);
  res.status(200).json({ logs });
});

export const listOutboxEventsHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
  const events = await dispatchService.listOutboxEvents(companyId, limit);
  res.status(200).json({ events });
});
