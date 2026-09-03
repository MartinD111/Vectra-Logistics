import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireCompanyId } from '../../core/auth/request-context';
import { dashboardService } from './dashboard.service';

export const getDashboardSummary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompanyId(req);
  
  const projects = req.query.projects ? (Array.isArray(req.query.projects) ? req.query.projects : [req.query.projects]) as string[] : undefined;
  const owners = req.query.owners ? (Array.isArray(req.query.owners) ? req.query.owners : [req.query.owners]) as string[] : undefined;
  const status = req.query.status as string | undefined;
  const qualityStatus = req.query.qualityStatus as string | undefined;
  const timePeriod = req.query.timePeriod as string | undefined;

  const summary = await dashboardService.getDashboardSummary(companyId, {
    projects,
    owners,
    status,
    qualityStatus,
    timePeriod,
  });

  res.json({ summary });
});
