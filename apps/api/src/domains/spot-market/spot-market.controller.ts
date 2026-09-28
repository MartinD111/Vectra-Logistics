import { Response } from 'express';
import { AuthRequest } from '../../core/auth/middleware';
import { AppError } from '../../core/errors/AppError';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { spotMarketService } from './spot-market.service';
import { rateIntelligenceService } from './rate-intelligence.service';
import { spotMarketRepository } from './spot-market.repository';
import { spotPublishingService } from './spot-publishing.service';
import { SaveSpotConfigSchema } from './dto/save-spot-config.dto';
import {
  QueryCorridorRateSchema,
  QueryLoadRateSchema,
  QueryBenchmarkHistorySchema,
} from './dto/query-rate-intelligence.dto';
import {
  PublishSpotLoadSchema,
  WithdrawSpotLoadSchema,
} from './dto/publish-spot-load.dto';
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

export const getCorridorIntelligence = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const parsed = QueryCorridorRateSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const query = parsed.data;
  const intelligence = await rateIntelligenceService.getCorridorRateIntelligence(companyId, {
    origin: {
      country: query.originCountry,
      postalCode: query.originPostal,
      city: query.originCity,
    },
    destination: {
      country: query.destCountry,
      postalCode: query.destPostal,
      city: query.destCity,
    },
    equipmentType: query.equipmentType,
    adrRequired: query.adrRequired,
    shipperRevenueEur: query.shipperRevenue,
    lowestInternalQuoteEur: query.internalQuote,
    force: query.force,
    baseRateOverride: query.baseRatePerKm,
    volatilityOverride: query.volatilityPct,
  });

  res.status(200).json({ intelligence });
});

export const getLoadIntelligence = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  if (!loadId) {
    throw new AppError(400, 'loadId is required');
  }

  const parsed = QueryLoadRateSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const query = parsed.data;
  const intelligence = await rateIntelligenceService.getRateIntelligenceForLoad(companyId, loadId, {
    force: query.force,
    baseRateOverride: query.baseRatePerKm,
    volatilityOverride: query.volatilityPct,
  });

  res.status(200).json({ intelligence });
});

export const refreshLoadIntelligence = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  if (!loadId) {
    throw new AppError(400, 'loadId is required');
  }

  const input = { ...req.query, ...req.body, force: true };
  const parsed = QueryLoadRateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const query = parsed.data;
  const intelligence = await rateIntelligenceService.getRateIntelligenceForLoad(companyId, loadId, {
    force: true,
    baseRateOverride: query.baseRatePerKm,
    volatilityOverride: query.volatilityPct,
  });

  res.status(200).json({ intelligence });
});

export const getBenchmarkHistory = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const parsed = QueryBenchmarkHistorySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const { corridorKey, equipmentType, limit } = parsed.data;
  const history = await spotMarketRepository.listBenchmarkHistory(
    companyId,
    corridorKey,
    equipmentType,
    limit
  );

  res.status(200).json({ history });
});

export const publishLoadToSpot = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  if (!loadId) {
    throw new AppError(400, 'loadId is required');
  }

  const parsed = PublishSpotLoadSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const result = await spotPublishingService.publishLoadToSpot(companyId, loadId, parsed.data);
  res.status(200).json({ result });
});

export const withdrawLoadFromSpot = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  if (!loadId) {
    throw new AppError(400, 'loadId is required');
  }

  const parsed = WithdrawSpotLoadSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, `Validation failed: ${parsed.error.issues[0]?.message}`);
  }

  const result = await spotPublishingService.withdrawLoadFromSpot(companyId, loadId, parsed.data.reason);
  res.status(200).json({ result });
});

export const getLoadSpotPostings = asyncHandler(async (req: AuthRequest, res: Response) => {
  const companyId = requireCompany(req);
  const loadId = req.params.loadId;
  if (!loadId) {
    throw new AppError(400, 'loadId is required');
  }

  const rows = await spotMarketRepository.findPostingsByLoad(companyId, loadId);
  res.status(200).json({ postings: rows });
});

