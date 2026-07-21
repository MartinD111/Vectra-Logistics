import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { actionsService } from './actions.service';

export const invokeAction = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await actionsService.invoke(requireRequestContext(req), req.body);
  res.status(201).json(detail);
});

export const getInvocationDetail = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await actionsService.getInvocationDetail(requireRequestContext(req), req.params.id);
  res.json(detail);
});

export const createGrant = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const grant = await actionsService.createGrant(requireRequestContext(req), req.body);
  res.status(201).json({ grant });
});

export const listGrants = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const grants = await actionsService.listGrants(requireRequestContext(req));
  res.json({ grants });
});
