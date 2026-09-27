import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  rankCarriers,
  invalidateCache,
  evaluateMargin,
  approveMargin,
  getReviewQueue,
  resendDispatchPacket,
  getDispatchPacket,
} from './tendering.controller';

const router = Router();

// All tendering routes require authentication
router.use(authenticateToken);

// Carrier ranking endpoint (TENDER-02)
router.post('/rank', rankCarriers);

// Manual or webhook cache invalidation endpoint
router.post('/invalidate', invalidateCache);

// Margin evaluation & review queue endpoints (TENDER-01)
router.get('/loads/review-queue', getReviewQueue);
router.post('/loads/:loadId/margin-evaluate', evaluateMargin);
router.post('/loads/:loadId/margin-approve', approveMargin);

// Dispatch packet compilation and transmission endpoints (DISPATCH-01)
router.get('/loads/:loadId/dispatch-packet', getDispatchPacket);
router.post('/loads/:loadId/dispatch-packet/resend', resendDispatchPacket);

export default router;
