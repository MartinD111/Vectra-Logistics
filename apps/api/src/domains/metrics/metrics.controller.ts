import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { metricsService } from './metrics.service';
import { SaveMetricSchema } from './dto/save-metric.dto';

const companyOf = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated');
  return companyId;
};

export const getProjectMetrics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  if (!projectId) throw new AppError(400, 'Project ID is required');
  const metrics = await metricsService.getProjectMetrics(companyOf(req), projectId);
  res.json(metrics);
});

export const getMetricHistory = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  if (!projectId) throw new AppError(400, 'Project ID is required');
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
  const history = await metricsService.getMetricHistory(companyOf(req), projectId, limit);
  res.json(history);
});

export const recalculateProjectMetrics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  if (!projectId) throw new AppError(400, 'Project ID is required');
  const metrics = await metricsService.recalculateProjectMetrics(companyOf(req), projectId);
  res.json({ success: true, metrics });
});

export const reportMetric = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { projectId } = req.params;
  if (!projectId) throw new AppError(400, 'Project ID is required');
  const parsed = SaveMetricSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message);
  }
  const metric = await metricsService.saveReportedMetric(companyOf(req), projectId, parsed.data);
  res.status(201).json(metric);
});
