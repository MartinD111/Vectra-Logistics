import { Router } from 'express';
import type { NextFunction, Response } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import { blockMarketplaceRemoved } from '../../core/capabilities/product-scope';
import { requireMarketplaceReviewerMw } from '../../core/auth/marketplaceReviewer';
import { requireRequestContext, type RequestWithContext } from '../../core/auth/request-context';
import { AppError } from '../../core/errors/AppError';
import {
  approveMarketplaceVersion,
  authorPlugin,
  exportMarketplaceCatalog,
  getMarketplaceSyncStatus,
  grantInstallCapabilities,
  importMarketplaceCatalog,
  installMarketplaceVersion,
  installPlugin,
  listAvailablePlugins,
  listMarketplacePublished,
  listMarketplaceReviewQueue,
  listPluginInstalls,
  listPluginVersions,
  rejectMarketplaceVersion,
  revokeMarketplaceVersion,
  submitPluginForReview,
  uninstallPluginInstall,
  upgradePluginInstall,
} from './plugins.controller';

// Kept separate from `requireCapability('workspace.admin')` since one is a
// role check and the other is a deployment-mode check, matching this
// codebase's existing pattern of composing small single-purpose middlewares
// rather than one large conditional. Defined locally in this file (not
// `core/auth/`) because it is specific to the plugins-marketplace import
// endpoint, not a general-purpose auth primitive like
// `requireMarketplaceReviewerMw`.
function requireOnPremImport(req: RequestWithContext, _res: Response, next: NextFunction) {
  try {
    const ctx = requireRequestContext(req);
    if (!ctx.deploymentCapabilities.allowsCatalogImport) {
      throw new AppError(403, 'Catalog import is only available on on-prem deployments');
    }
    next();
  } catch (error) {
    next(error);
  }
}

const router = Router();
router.use(authenticateToken);
router.use('/marketplace', blockMarketplaceRemoved);
router.post('/installs/:id/submit', blockMarketplaceRemoved);

// `/installs`-prefixed literal routes must be registered before the generic
// `/:id/...` wildcard routes below, or Express would greedily match
// `installs` as an `:id` param value (T-37-14).
router.get('/installs', requireCapability('program.build'), listPluginInstalls);
router.post('/installs/:id/upgrade', requireCapability('workspace.admin'), upgradePluginInstall);
router.post('/installs/:id/submit', requireCapability('workspace.admin'), submitPluginForReview);
router.post('/installs/:id/grant-capabilities', requireCapability('workspace.admin'), grantInstallCapabilities);
router.delete('/installs/:id', requireCapability('workspace.admin'), uninstallPluginInstall);

// New literal, single-segment route — its exact position relative to the
// `/:id/*` wildcards below is safe regardless (a 1-segment POST /author
// request can never match a 2-segment `/:id/versions`/`/:id/install`
// route), but it's kept in the literal-routes-first block for readability
// and consistency with this file's established T-37-14 convention.
router.post('/author', requireCapability('program.build'), authorPlugin);

// `/marketplace/*` is a second literal-segment prefix (alongside `/installs`
// and `/author`) and must ALSO precede the generic `/:id/*` wildcards below,
// per this file's own T-37-14 convention.
router.get('/marketplace/queue', requireMarketplaceReviewerMw, listMarketplaceReviewQueue);
router.get('/marketplace/published', requireMarketplaceReviewerMw, listMarketplacePublished);
router.get('/marketplace/sync-status', requireCapability('program.build'), getMarketplaceSyncStatus);
router.post('/marketplace/:versionId/approve', requireMarketplaceReviewerMw, approveMarketplaceVersion);
router.post('/marketplace/:versionId/reject', requireMarketplaceReviewerMw, rejectMarketplaceVersion);
router.post('/marketplace/:versionId/revoke', requireMarketplaceReviewerMw, revokeMarketplaceVersion);
router.get('/marketplace/export', requireMarketplaceReviewerMw, exportMarketplaceCatalog);
router.post('/marketplace/import', requireCapability('workspace.admin'), requireOnPremImport, importMarketplaceCatalog);
// D-08 — installing a marketplace-origin plugin is an ordinary company-admin
// action, not a reviewer action; any authenticated admin of any company may
// install any `published` catalog entry, cross-company by design.
router.post('/marketplace/:versionId/install', requireCapability('workspace.admin'), installMarketplaceVersion);

router.get('/', requireCapability('program.build'), listAvailablePlugins);
router.get('/:id/versions', requireCapability('program.build'), listPluginVersions);
router.post('/:id/install', requireCapability('workspace.admin'), installPlugin);

export default router;
