import { Response } from 'express';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext, RequestWithContext } from '../../core/auth/request-context';
import { pluginsService } from './plugins.service';

export const listAvailablePlugins = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const plugins = await pluginsService.listAvailable(requireRequestContext(req));
  res.json({ plugins });
});

export const listPluginVersions = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const versions = await pluginsService.listVersions(requireRequestContext(req), req.params.id);
  res.json({ versions });
});

export const listPluginInstalls = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const installs = await pluginsService.listInstalls(requireRequestContext(req));
  res.json({ installs });
});

export const installPlugin = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const install = await pluginsService.install(requireRequestContext(req), req.params.id, req.body);
  res.status(201).json({ install });
});

export const upgradePluginInstall = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const install = await pluginsService.upgrade(requireRequestContext(req), req.params.id, req.body);
  res.json({ install });
});

export const uninstallPluginInstall = asyncHandler(async (req: RequestWithContext, res: Response) => {
  await pluginsService.uninstall(requireRequestContext(req), req.params.id);
  res.status(204).send();
});

export const authorPlugin = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await pluginsService.authorAndInstall(requireRequestContext(req), req.body);
  res.status(201).json({ install: detail });
});

export const grantInstallCapabilities = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const detail = await pluginsService.grantCapabilities(requireRequestContext(req), req.params.id);
  res.json({ install: detail });
});

export const submitPluginForReview = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const version = await pluginsService.submitForReview(requireRequestContext(req), req.params.id);
  res.json({ version });
});

export const listMarketplaceReviewQueue = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const queue = await pluginsService.listReviewQueue(requireRequestContext(req));
  res.json({ queue });
});

export const listMarketplacePublished = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const catalog = await pluginsService.listPublishedCatalog(requireRequestContext(req));
  res.json({ catalog });
});

export const approveMarketplaceVersion = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const version = await pluginsService.approve(requireRequestContext(req), req.params.versionId);
  res.json({ version });
});

export const rejectMarketplaceVersion = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const version = await pluginsService.reject(requireRequestContext(req), req.params.versionId, req.body);
  res.json({ version });
});

export const revokeMarketplaceVersion = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const version = await pluginsService.revoke(requireRequestContext(req), req.params.versionId, req.body);
  res.json({ version });
});

// Not wrapped in an envelope object — the response body IS the export bundle
// shape (`{ schema_version, exported_at, exported_by_email, versions }`),
// matching the on-prem import bundle's own top-level shape so the same JSON
// file can be piped between the two endpoints without unwrapping.
export const exportMarketplaceCatalog = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const bundle = await pluginsService.exportCatalog(requireRequestContext(req));
  res.json(bundle);
});

export const importMarketplaceCatalog = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const result = await pluginsService.importCatalog(requireRequestContext(req), req.body);
  res.status(201).json(result);
});

export const getMarketplaceSyncStatus = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const lastSyncedAt = await pluginsService.getLastSyncedAt(requireRequestContext(req));
  res.json({ last_synced_at: lastSyncedAt });
});

// D-06 install-from-catalog path — mirrors installPlugin's exact response
// shape ({ install }, status 201), differing only in which service method it
// calls and that the target is identified by versionId (a catalog row id),
// not pluginId + body version string.
export const installMarketplaceVersion = asyncHandler(async (req: RequestWithContext, res: Response) => {
  const install = await pluginsService.installFromCatalog(requireRequestContext(req), req.params.versionId, req.body);
  res.status(201).json({ install });
});
