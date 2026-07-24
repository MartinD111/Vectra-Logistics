import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  installPlugin,
  listAvailablePlugins,
  listPluginInstalls,
  listPluginVersions,
  uninstallPluginInstall,
  upgradePluginInstall,
} from './plugins.controller';

const router = Router();
router.use(authenticateToken);

// `/installs`-prefixed literal routes must be registered before the generic
// `/:id/...` wildcard routes below, or Express would greedily match
// `installs` as an `:id` param value (T-37-14).
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);

export default router;
