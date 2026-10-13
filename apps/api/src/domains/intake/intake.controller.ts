import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { requireCompanyId } from '../../core/auth/request-context';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { intakeService } from './intake.service';

export const analyzeIntake = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await intakeService.analyzeIntake(requireCompanyId(req), req.body, req.file);
  res.json({ success: true, data: result });
});
