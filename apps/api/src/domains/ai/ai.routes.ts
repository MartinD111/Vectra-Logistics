import { Router } from 'express';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import { getAiConfig, saveAiConfig, completeAi, translateAi } from './ai.controller';

const router = Router();

// GET returns AiConfigPublic only; secret-bearing configuration writes stay admin-only.
router.get('/config', authenticateToken, getAiConfig);
router.post('/config', authenticateToken, requireRole(['admin']), saveAiConfig);

// Completions are available to any authenticated user of the company (the
// generator feature) — the key stays server-side; users never see it.
router.post('/complete', authenticateToken, completeAi);

// Chat auto-translate (demo fallback when no cloud provider is configured).
router.post('/translate', authenticateToken, translateAi);

export default router;
