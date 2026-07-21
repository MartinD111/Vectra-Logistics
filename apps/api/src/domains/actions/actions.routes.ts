import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  createGrant,
  getInvocationDetail,
  invokeAction,
  listGrants,
} from './actions.controller';

const router = Router();
router.use(authenticateToken);

router.post('/invoke', requireCapability('action.invoke'), invokeAction);
router.get('/invocations/:id', getInvocationDetail);
router.post('/grants', requireCapability('workspace.admin'), createGrant);
router.get('/grants', requireCapability('workspace.admin'), listGrants);

export default router;
