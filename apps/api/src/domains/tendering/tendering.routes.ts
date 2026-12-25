import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  rankCarriers,
  invalidateCache,
  evaluateMargin,
  approveMargin,
  getReviewQueue,
  resendDispatchPacket,
  getDispatchPacket,
  startWaterfall,
  acceptTender,
  rejectTender,
  getLoadTenders,
  getControlTowerFunnel,
  forceTimeout,
  withdrawTender,
  extendTimeout,
} from './tendering.controller';

const router = Router();

// All tendering routes require authentication
router.use(authenticateToken);

// Carrier ranking endpoint (TENDER-02)
router.post('/rank', requireCapability('dispatch.manage'), rankCarriers);

// Manual or webhook cache invalidation endpoint
router.post('/invalidate', requireCapability('dispatch.manage'), invalidateCache);

// Margin evaluation & review queue endpoints (TENDER-01)
router.get('/loads/review-queue', requireCapability('record.read'), getReviewQueue);
router.post('/loads/:loadId/margin-evaluate', requireCapability('dispatch.manage'), evaluateMargin);
router.post('/loads/:loadId/margin-approve', requireCapability('tendering.approve'), approveMargin);

// Dispatch packet compilation and transmission endpoints (DISPATCH-01)
router.get('/loads/:loadId/dispatch-packet', requireCapability('record.read'), getDispatchPacket);
router.post('/loads/:loadId/dispatch-packet/resend', requireCapability('dispatch.manage'), resendDispatchPacket);

// Waterfall tendering state machine endpoints (TENDER-03)
router.post('/loads/:loadId/waterfall-start', requireCapability('dispatch.manage'), startWaterfall);
router.get('/loads/:loadId/tenders', requireCapability('record.read'), getLoadTenders);
router.post('/tenders/:tenderId/accept', requireCapability('tendering.approve'), acceptTender);
router.post('/tenders/:tenderId/reject', requireCapability('dispatch.manage'), rejectTender);

// Control Tower & manual overrides (MONITOR-01)
router.get('/control-tower/funnel', requireCapability('record.read'), getControlTowerFunnel);
router.post('/tenders/:tenderId/force-timeout', requireCapability('tendering.approve'), forceTimeout);
router.post('/loads/:loadId/withdraw', requireCapability('tendering.approve'), withdrawTender);
router.post('/tenders/:tenderId/extend-timeout', requireCapability('dispatch.manage'), extendTimeout);

export default router;

