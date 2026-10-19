// Public (no-auth) gate-camera surface for ANPR/OCR reads. Mounted at
// /api/webhooks in server.ts — deliberately NOT behind authenticateToken.
// The gate JWT, verified inside each handler via verifyTrustedPublicRequest,
// is the only credential (mirrors pod.public.routes.ts's single-use-token
// pattern). Replaces webhookRoutes.ts's carrying of these two routes,
// which was deleted along with the unauthenticated /:provider catch-all (D-01).

import { Router } from 'express';
import { comingSoon } from '../../core/capabilities/product-scope';
import { anprWebhook, ocrWebhook } from './gate.controller';
import { asyncHandler } from '../../core/errors/asyncHandler';

const router = Router();
router.use(comingSoon('Yard gate check-in'));

router.post('/anpr', asyncHandler(anprWebhook));
router.post('/ocr', asyncHandler(ocrWebhook));

export default router;
