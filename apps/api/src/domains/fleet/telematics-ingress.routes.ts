import { Router, Request, Response } from 'express';
import express from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { AppError } from '../../core/errors/AppError';
import { receiveWebhook, healthCheck, triggerAutoApprove } from './telematics-ingress.controller';
import { authenticateToken } from '../../core/auth/middleware';

const router = Router();

// Ingress health diagnostics (authenticated via JWT)
router.get('/health', authenticateToken, healthCheck);

// Autonomous Stop Progression Sweeper (authenticated via JWT)
router.post('/auto-approve', authenticateToken, triggerAutoApprove);

// Connection-less legacy ingress URLs cannot establish tenant authority.
router.post('/:provider', (_req, _res, next) => {
  next(new AppError(401, 'Provider connection binding is required'));
});

const captureRawBody = (req: Request, _res: Response, body: Buffer): void => {
  (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(body);
};

// Hardware adapters sign the exact bytes. JSON is captured by server.ts;
// these parsers capture the binary/text formats accepted by the codecs.
router.post(
  '/:provider/:connectionId',
  express.raw({
    type: ['application/octet-stream', 'application/x-binary', 'binary/octet-stream'],
    limit: '10mb',
    verify: captureRawBody,
  }),
  express.text({
    type: ['text/plain', 'application/hex'],
    limit: '10mb',
    verify: captureRawBody,
  }),
  asyncHandler(receiveWebhook),
);

export default router;
