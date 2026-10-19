import { Router } from 'express';
import { authenticateToken, requireRole } from '../../core/auth/middleware';
import { comingSoon } from '../../core/capabilities/product-scope';
import {
  listSuggestions, listPartials, createPartial, scan, acceptSuggestion, dismissSuggestion,
  bundle, applyBundle, applySuggestion,
} from './ltl.controller';

const router = Router();
router.use(authenticateToken, requireRole(['carrier', 'admin']));
router.use(comingSoon('LTL matching and shipment consolidation'));

router.get('/suggestions', listSuggestions);
router.get('/partials', listPartials);
router.post('/partials', createPartial);
router.post('/scan', scan);
router.post('/bundle', bundle);
router.post('/bundle/apply', applyBundle);
router.post('/suggestions/:id/accept', acceptSuggestion);
router.post('/suggestions/:id/apply', applySuggestion);
router.post('/suggestions/:id/dismiss', dismissSuggestion);

export default router;
