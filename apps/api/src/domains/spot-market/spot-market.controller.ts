import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { spotMarketService } from './spot-market.service';
import { SaveSpotConfigSchema } from './dto/save-spot-config.dto';
import { SpotProvider } from './spot-market.types';

const requireCompany = (req: AuthRequest): string => {
  const companyId = req.user?.company_id;
  if (!companyId) throw new AppError(403, 'No company associated with current user');
  return companyId;
};

const parseProvider = (providerParam: string): SpotProvider => {
  const p = providerParam.toLowerCase();
  if (p !== 'timocom' && p !== 'transporeon') {
    throw new AppError(400, `Invalid spot market provider '${providerParam}'. Supported: 'timocom', 'transporeon'`);
  }
  return p as SpotProvider;
};

export const listConfigs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const configs = await spotMarketService.listConfigs(companyId);
  res.status(200).json({ configs });
});

export const getConfig = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const provider = parseProvider(req.params.provider);
  const config = await spotMarketService.getConfig(companyId, provider);
  res.status(200).json({ config });
});

export const saveConfig = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const provider = parseProvider(req.params.provider);

  const parsed = SaveSpotConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const config = await spotMarketService.saveConfig(companyId, provider, parsed.data);
  res.status(200).json({ config });
});

export const testConnection = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const provider = parseProvider(req.params.provider);

  const result = await spotMarketService.testConnection(companyId, provider);
  res.status(200).json({ result });
});

export const deleteConfig = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const provider = parseProvider(req.params.provider);

  await spotMarketService.deleteConfig(companyId, provider);
  res.status(200).json({ success: true, message: `Configuration for ${provider} deleted.` });
});
