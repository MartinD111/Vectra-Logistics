import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  listWorkspaces,
  createWorkspace,
  listPresets,
  getCurrentWorkspace,
  getWorkspace,
  updateBranding,
  updateSettings,
  applyPresets,
  removePreset,
} from './workspaces.controller';

const router = Router();

// All workspace routes require an authenticated user.
router.use(authenticateToken);

// Company workspace list + create-on-open (before /:id).
router.get('/', listWorkspaces);
router.post('/', createWorkspace);

// Presets (the selectable workspace "types"). Registered before /:id so the
// literal "presets" segment is never matched as a workspace :id.
router.get('/presets', listPresets);

// Current company's workspace.
router.get('/current', getCurrentWorkspace);

// Single workspace + its applied presets.
router.get('/:id', getWorkspace);

// Branding (admin of the owning company).
router.patch('/:id/branding', updateBranding);
router.patch('/:id/settings', updateSettings);

// Applied presets (multi-select types).
router.post('/:id/presets', applyPresets);
router.delete('/:id/presets/:presetId', removePreset);

export default router;
