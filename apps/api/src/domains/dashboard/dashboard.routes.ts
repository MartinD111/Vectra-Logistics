import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { getDashboardSummary } from './dashboard.controller';

const router = Router();

router.use(authenticateToken);

router.get('/summary', getDashboardSummary);

export default router;
