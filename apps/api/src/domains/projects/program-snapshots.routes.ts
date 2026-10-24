import { Router } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireCapability } from '../../core/capabilities';
import { AuthRequest } from '../../core/auth/middleware';
import { requireRequestContext, requireCompanyId } from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import { programSnapshotsService as service } from './program-snapshots.service';

const router = Router({ mergeParams: true });
router.use(requireCapability('program.run'));
const scope = (req: AuthRequest) => {
  const ctx = requireRequestContext(req);
  if (!ctx.user?.id) throw new AppError(401, 'Sign in to save or restore an execution');
  return [requireCompanyId(req), ctx.user.id, req.params.programId] as const;
};
router.get('/', asyncHandler(async (req: AuthRequest, res) => { res.json({ snapshots: await service.list(...scope(req)) }); }));
router.post('/', asyncHandler(async (req: AuthRequest, res) => { res.status(201).json({ snapshot: await service.save(...scope(req), req.body) }); }));
router.get('/:snapshotId', asyncHandler(async (req: AuthRequest, res) => { res.json({ snapshot: await service.get(...scope(req), req.params.snapshotId) }); }));
router.delete('/:snapshotId', asyncHandler(async (req: AuthRequest, res) => { await service.remove(...scope(req), req.params.snapshotId); res.status(204).send(); }));
export default router;
