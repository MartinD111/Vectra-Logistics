import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  getProjectMetrics,
  getMetricHistory,
  recalculateProjectMetrics,
  reportMetric,
} from './metrics.controller';

const router = Router();
router.use(authenticateToken);

router.get('/:projectId/metrics', getProjectMetrics);
router.get('/:projectId/metrics/history', getMetricHistory);
router.post('/:projectId/metrics/recalculate', recalculateProjectMetrics);
router.post('/:projectId/metrics/reported', reportMetric);

export default router;
