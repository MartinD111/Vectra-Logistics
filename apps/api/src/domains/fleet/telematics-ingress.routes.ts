import { Router } from 'express';
import express from 'express';
import { receiveWebhook, healthCheck, triggerAutoApprove } from './telematics-ingress.controller';
import { authenticateToken } from '../../core/auth/middleware';

const router = Router();

// Ingress health diagnostics (authenticated via JWT)
router.get('/health', authenticateToken, healthCheck);

// Autonomous Stop Progression Sweeper (authenticated via JWT)
router.post('/auto-approve', authenticateToken, triggerAutoApprove);

// Ingress webhook for IoT hardware (Teltonika, Ruptela, generic forwarders)
// Secured via x-telematics-secret header or token parameter (no JWT)
router.post(
  '/:provider',
  express.raw({
    type: ['application/octet-stream', 'application/x-binary', 'binary/octet-stream'],
    limit: '10mb',
  }),
  express.text({
    type: ['text/plain', 'application/hex'],
    limit: '10mb',
  }),
  receiveWebhook
);

export default router;
