import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  listConfigs,
  getConfig,
  saveConfig,
  testConnection,
  deleteConfig,
} from './spot-market.controller';

const router = Router();

// All spot market routes require authentication
router.use(authenticateToken);

router.get('/configs', listConfigs);
router.get('/configs/:provider', getConfig);
router.post('/configs/:provider', saveConfig);
router.post('/configs/:provider/test', testConnection);
router.delete('/configs/:provider', deleteConfig);

export default router;
