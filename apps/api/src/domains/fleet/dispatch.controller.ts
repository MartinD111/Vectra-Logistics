import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { dispatchService } from './dispatch.service';

const requireCompany = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};

export const reorderStopsHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const { stop_ids } = req.body;
  const result = await dispatchService.reorderStops(companyId, loadId, stop_ids);
  res.status(200).json(result);
});

export const updateStopStatusHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { stopId } = req.params;
  const { status, manual_override } = req.body;
  const result = await dispatchService.updateStopStatus(
    companyId,
    stopId,
    status,
    manual_override !== false
  );
  res.status(200).json({ stop: result });
});

export const transitionLoadStatusHandler = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const { loadId } = req.params;
  const { status, note } = req.body;
  const result = await dispatchService.transitionLoadStatus(companyId, loadId, status, note);
  res.status(200).json({ load: result });
});
