import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import {
  authorPlugin,
  grantInstallCapabilities,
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
router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), grantInstallCapabilities);
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

// New literal, single-segment route — its exact position relative to the
// `/:id/*` wildcards below is safe regardless (a 1-segment POST /author
// request can never match a 2-segment `/:id/versions`/`/:id/install`
// route), but it's kept in the literal-routes-first block for readability
// and consistency with this file's established T-37-14 convention.
router.post('/author', requireCapability('program.build'), authorPlugin);

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);

export default router;
