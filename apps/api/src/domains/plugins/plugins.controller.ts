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
