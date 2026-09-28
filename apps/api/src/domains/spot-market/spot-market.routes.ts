import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  listConfigs,
  getConfig,
  saveConfig,
  testConnection,
  deleteConfig,
  getCorridorIntelligence,
  getLoadIntelligence,
  refreshLoadIntelligence,
  getBenchmarkHistory,
  publishLoadToSpot,
  withdrawLoadFromSpot,
  getLoadSpotPostings,
} from './spot-market.controller';

const router = Router();

// All spot market routes require authentication
router.use(authenticateToken);

router.get('/configs', listConfigs);
router.get('/configs/:provider', getConfig);
router.post('/configs/:provider', saveConfig);
router.post('/configs/:provider/test', testConnection);
router.delete('/configs/:provider', deleteConfig);

// Rate intelligence endpoints (SPOT-02)
router.get('/rate-intelligence/corridor', getCorridorIntelligence);
router.get('/rate-intelligence/loads/:loadId', getLoadIntelligence);
router.post('/rate-intelligence/loads/:loadId/refresh', refreshLoadIntelligence);
router.get('/rate-intelligence/history', getBenchmarkHistory);

// Spot publishing & postings endpoints (SPOT-03)
router.post('/loads/:loadId/publish', publishLoadToSpot);
router.post('/loads/:loadId/withdraw', withdrawLoadFromSpot);
router.get('/loads/:loadId/postings', getLoadSpotPostings);

export default router;
