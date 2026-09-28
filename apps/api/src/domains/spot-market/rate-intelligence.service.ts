import { redisClient } from '../../core/db/redis';
import { AppError } from '../../core/errors/AppError';
import { decryptSecret } from '../../core/crypto/secretBox';
import { recordsRepository } from '../records/records.repository';
import { marginService, MarginService } from '../tendering/margin.service';
import { spotMarketRepository, SpotMarketRepository } from './spot-market.repository';
import {
  SpotBenchmarkResolution,
  SpotProvider,
  SpotRateIntelligence,
  RateComparisonSemaphore,
  ProviderBenchmarkResponse,
} from './spot-market.types';
import { ISpotProviderAdapter } from './adapters/spot-provider.adapter';
import { timocomAdapter } from './adapters/timocom.adapter';
import { transporeonAdapter } from './adapters/transporeon.adapter';
import {
  resolveDistanceKm,
  simulatePricing,
} from './simulation/pricing-model';

const CACHE_TTL_SECONDS = 14400; // 4 hours (D-09)

export interface QueryRateIntelligenceOptions {
  origin: {
    country: string;
    postalCode?: string;
    city?: string;
    lat?: number;
    lon?: number;
  };
  destination: {
    country: string;
    postalCode?: string;
    city?: string;
    lat?: number;
    lon?: number;
  };
  equipmentType?: string;
  adrRequired?: boolean;
  distanceKm?: number;
  shipperRevenueEur?: number;
  lowestInternalQuoteEur?: number;
  internalQuoteComponents?: {
    baseRateEur?: number;
    bafEur?: number;
    accessorialsEur?: number;
  };
  force?: boolean;
  baseRateOverride?: number;
  volatilityOverride?: number;
  minMarginThresholdPct?: number;
  loadId?: string;
  resolutionOverride?: SpotBenchmarkResolution;
}

/**
 * Resolves hierarchical corridor matching (D-01, D-03):
 * 1. exact_postal: DE-80331:FR-75002
 * 2. postal_region: DE-80:FR-75
 * 3. country: DE:FR
 * Directional: strictly Origin -> Destination (A -> B only).
 */
export function resolveCorridorHierarchy(
  origin: { country: string; postalCode?: string },
  destination: { country: string; postalCode?: string }
): {
  corridorKey: string;
  resolution: SpotBenchmarkResolution;
} {
  const oCountry = (origin.country || 'EU').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const dCountry = (destination.country || 'EU').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const oPostal = (origin.postalCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const dPostal = (destination.postalCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  if (oPostal.length >= 3 && dPostal.length >= 3) {
    return {
      corridorKey: `${oCountry}-${oPostal}:${dCountry}-${dPostal}`,
      resolution: 'exact_postal',
    };
  }

  if (oPostal.length >= 2 && dPostal.length >= 2) {
    return {
      corridorKey: `${oCountry}-${oPostal.slice(0, 2)}:${dCountry}-${dPostal.slice(0, 2)}`,
      resolution: 'postal_region',
    };
  }

  return {
    corridorKey: `${oCountry}:${dCountry}`,
    resolution: 'country',
  };
}

/**
 * Evaluates operational status semaphore (D-06):
 * - favorable: margin >= 15% AND (arbitrage undefined OR >= -€20), OR arbitrage >= €100 AND margin >= 10%.
 * - neutral: 10% <= margin < 15% OR |arbitrage| <= €50 with margin >= 10%.
 * - unfavorable: margin < 10% OR arbitrage < -€50.
 */
export function evaluateSemaphore(
  spotMarginPct: number,
  arbitrageDeltaEur?: number
): RateComparisonSemaphore {
  if (spotMarginPct < 10.0 || (arbitrageDeltaEur !== undefined && arbitrageDeltaEur < -50)) {
    return 'unfavorable';
  }

  if (
    (spotMarginPct >= 15.0 && (arbitrageDeltaEur === undefined || arbitrageDeltaEur >= -20)) ||
    (arbitrageDeltaEur !== undefined && arbitrageDeltaEur >= 100 && spotMarginPct >= 10.0)
  ) {
    return 'favorable';
  }

  return 'neutral';
}

/**
 * Calculates margin ceiling buy cap (D-08):
 * Shipper Revenue * (1 - thresholdPct / 100)
 */
export function calculateCeilingCap(shipperRevenueEur: number, thresholdPct = 15.0): number {
  if (shipperRevenueEur <= 0) return 0;
  return Math.round(shipperRevenueEur * (1 - thresholdPct / 100) * 100) / 100;
}

export class RateIntelligenceService {
  private repo: SpotMarketRepository;
  private adapters: Record<SpotProvider, ISpotProviderAdapter>;
  private marginService: MarginService;
  private recordsRepo: typeof recordsRepository;
  private memoryCache = new Map<string, { data: SpotRateIntelligence; expiresAt: number }>();

  constructor(
    repo: SpotMarketRepository = spotMarketRepository,
    adapters: Record<SpotProvider, ISpotProviderAdapter> = {
      timocom: timocomAdapter,
      transporeon: transporeonAdapter,
    },
    marginSvc: MarginService = marginService,
    recordsRepo: typeof recordsRepository = recordsRepository
  ) {
    this.repo = repo;
    this.adapters = adapters;
    this.marginService = marginSvc;
    this.recordsRepo = recordsRepo;
  }

  /**
   * Retrieves or computes rate intelligence for an arbitrary corridor specification.
   */
  async getCorridorRateIntelligence(
    companyId: string,
    options: QueryRateIntelligenceOptions
  ): Promise<SpotRateIntelligence> {
    const { corridorKey, resolution: autoResolution } = resolveCorridorHierarchy(
      options.origin,
      options.destination
    );
    const resolution = options.resolutionOverride || autoResolution;
    const equipmentType = (options.equipmentType || 'curtainsider').toLowerCase().trim();

    // Cache key partitioned by tenant and corridor (D-10, D-11)
    const cacheKey = `spot_rate:${companyId}:${corridorKey}:${equipmentType}:agg`;

    // 1. Check Cache (if not force refresh)
    if (!options.force) {
      const cached = await this.getCachedBenchmark(cacheKey);
      if (cached) {
        // Re-evaluate comparison metrics against caller's input revenue/quotes
        return this.recomputeComparison(cached, options);
      }
    }

    const distanceKm = resolveDistanceKm({
      distanceKm: options.distanceKm,
      origin: options.origin,
      destination: options.destination,
    });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + CACHE_TTL_SECONDS * 1000);

    // 2. Query configured providers or fall back to simulation
    const configs = await this.repo.listConfigs(companyId);
    const activeConfigs = configs.filter((c) => c.is_enabled && c.status !== 'error');

    let benchmarkData: {
      minEur: number;
      avgEur: number;
      maxEur: number;
      ratePerKmEur: number;
      sampleCount: number;
      confidence: number;
      providers: Array<{
        provider: string;
        minEur: number;
        avgEur: number;
        maxEur: number;
        ratePerKmEur: number;
        sampleCount?: number;
        isSimulated: boolean;
      }>;
      isSimulated: boolean;
      isStale: boolean;
      staleReason?: string;
      cachedAt: string;
      expiresAt: string;
    };

    if (activeConfigs.length === 0) {
      // Pure simulation fallback (D-14)
      const sim = simulatePricing({
        distanceKm,
        origin: options.origin,
        destination: options.destination,
        corridorKey,
        equipmentType,
        adrRequired: options.adrRequired,
        baseRateOverride: options.baseRateOverride,
        volatilityOverride: options.volatilityOverride,
      });

      benchmarkData = {
        minEur: sim.minEur,
        avgEur: sim.avgEur,
        maxEur: sim.maxEur,
        ratePerKmEur: sim.ratePerKmEur,
        sampleCount: 1,
        confidence: 0.85,
        providers: [
          {
            provider: 'simulated',
            minEur: sim.minEur,
            avgEur: sim.avgEur,
            maxEur: sim.maxEur,
            ratePerKmEur: sim.ratePerKmEur,
            sampleCount: 1,
            isSimulated: true,
          },
        ],
        isSimulated: true,
        isStale: false,
        cachedAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
      };
    } else {
      // Parallel multi-exchange querying (D-04)
      const queryPromises = activeConfigs.map(async (cfg) => {
        const adapter = this.adapters[cfg.provider];
        if (!adapter) return null;

        let credentials: unknown = null;
        if (cfg.credentials_enc) {
          try {
            credentials = JSON.parse(decryptSecret(cfg.credentials_enc));
          } catch (err) {
            console.warn(`[RateIntelligenceService] Decrypt error for ${cfg.provider}:`, err);
          }
        }

        return adapter.fetchRateBenchmark(credentials, cfg.environment, {
          origin: options.origin,
          destination: options.destination,
          corridorKey,
          equipmentType,
          distanceKm,
          adrRequired: options.adrRequired,
          settings: {
            ...cfg.settings_json,
            simulation: {
              baseRatePerKm:
                options.baseRateOverride ?? (cfg.settings_json?.simulation as any)?.baseRatePerKm,
              volatilityPct:
                options.volatilityOverride ?? (cfg.settings_json?.simulation as any)?.volatilityPct,
            },
          },
        });
      });

      const settled = await Promise.allSettled(queryPromises);
      const successes: ProviderBenchmarkResponse[] = [];

      for (const res of settled) {
        if (res.status === 'fulfilled' && res.value) {
          successes.push(res.value);
        }
      }

      if (successes.length > 0) {
        const minEur = Math.min(...successes.map((s) => s.minEur));
        const maxEur = Math.max(...successes.map((s) => s.maxEur));
        const avgEur =
          Math.round((successes.reduce((acc, s) => acc + s.avgEur, 0) / successes.length) * 100) /
          100;
        const ratePerKmEur =
          distanceKm > 0 ? Math.round((avgEur / distanceKm) * 10000) / 10000 : 0;
        const sampleCount = successes.reduce((acc, s) => acc + (s.sampleCount || 1), 0);
        const confidence =
          Math.round(
            (successes.reduce((acc, s) => acc + s.confidence, 0) / successes.length) * 100
          ) / 100;
        const isSimulated = successes.every((s) => s.isSimulated);

        benchmarkData = {
          minEur,
          avgEur,
          maxEur,
          ratePerKmEur,
          sampleCount,
          confidence,
          providers: successes.map((s) => ({
            provider: s.provider,
            minEur: s.minEur,
            avgEur: s.avgEur,
            maxEur: s.maxEur,
            ratePerKmEur: s.ratePerKmEur,
            sampleCount: s.sampleCount,
            isSimulated: s.isSimulated,
          })),
          isSimulated,
          isStale: false,
          cachedAt: now.toISOString(),
          expiresAt: expiresAt.toISOString(),
        };
      } else {
        // All active providers failed; check PostgreSQL for historical snapshot (D-12)
        const snapshot = await this.repo.findLatestBenchmark(companyId, corridorKey, equipmentType);

        if (snapshot) {
          benchmarkData = {
            minEur: Number(snapshot.min_eur),
            avgEur: Number(snapshot.avg_eur),
            maxEur: Number(snapshot.max_eur),
            ratePerKmEur: Number(snapshot.rate_per_km_eur),
            sampleCount: snapshot.sample_count,
            confidence: Number(snapshot.confidence_score),
            providers: [
              {
                provider: snapshot.provider,
                minEur: Number(snapshot.min_eur),
                avgEur: Number(snapshot.avg_eur),
                maxEur: Number(snapshot.max_eur),
                ratePerKmEur: Number(snapshot.rate_per_km_eur),
                sampleCount: snapshot.sample_count,
                isSimulated: snapshot.is_simulated,
              },
            ],
            isSimulated: snapshot.is_simulated,
            isStale: true,
            staleReason: 'External provider unreachable; falling back to historical snapshot',
            cachedAt: snapshot.cached_at.toISOString(),
            expiresAt: snapshot.expires_at.toISOString(),
          };
        } else {
          // Simulation fallback if no snapshot exists
          const sim = simulatePricing({
            distanceKm,
            origin: options.origin,
            destination: options.destination,
            corridorKey,
            equipmentType,
            adrRequired: options.adrRequired,
            baseRateOverride: options.baseRateOverride,
            volatilityOverride: options.volatilityOverride,
          });

          benchmarkData = {
            minEur: sim.minEur,
            avgEur: sim.avgEur,
            maxEur: sim.maxEur,
            ratePerKmEur: sim.ratePerKmEur,
            sampleCount: 1,
            confidence: 0.85,
            providers: [
              {
                provider: 'simulated',
                minEur: sim.minEur,
                avgEur: sim.avgEur,
                maxEur: sim.maxEur,
                ratePerKmEur: sim.ratePerKmEur,
                sampleCount: 1,
                isSimulated: true,
              },
            ],
            isSimulated: true,
            isStale: true,
            staleReason: 'External provider unreachable; simulated rate generated',
            cachedAt: now.toISOString(),
            expiresAt: expiresAt.toISOString(),
          };
        }
      }
    }

    // 3. Compute Comparison & Margins
    const comparison = this.calculateComparisonMetrics(benchmarkData.avgEur, options);

    const result: SpotRateIntelligence = {
      corridor: {
        origin: {
          country: options.origin.country,
          postalCode: options.origin.postalCode,
          city: options.origin.city,
        },
        destination: {
          country: options.destination.country,
          postalCode: options.destination.postalCode,
          city: options.destination.city,
        },
        corridorKey,
        distanceKm,
        equipmentType,
        resolution,
      },
      benchmark: {
        minEur: benchmarkData.minEur,
        avgEur: benchmarkData.avgEur,
        maxEur: benchmarkData.maxEur,
        ratePerKmEur: benchmarkData.ratePerKmEur,
        currency: 'EUR',
        sampleCount: benchmarkData.sampleCount,
        confidence: benchmarkData.confidence,
        providers: benchmarkData.providers,
      },
      comparison,
      metadata: {
        isSimulated: benchmarkData.isSimulated,
        isStale: benchmarkData.isStale,
        staleReason: benchmarkData.staleReason,
        cachedAt: benchmarkData.cachedAt,
        expiresAt: benchmarkData.expiresAt,
        simulationNotice: benchmarkData.isSimulated
          ? 'Live exchange rates simulated. Configure Timocom or Transporeon in Integrations to enable real-time market rates.'
          : undefined,
      },
    };

    // 4. Dual Storage: Cache in Redis/Memory and save snapshot to PostgreSQL
    if (!benchmarkData.isStale) {
      await this.setCachedBenchmark(cacheKey, result);

      try {
        await this.repo.saveBenchmark({
          company_id: companyId,
          load_id: options.loadId || null,
          provider: benchmarkData.isSimulated ? 'simulated' : 'aggregated',
          corridor_key: corridorKey,
          origin_country: options.origin.country,
          origin_postal: options.origin.postalCode || null,
          origin_city: options.origin.city || null,
          destination_country: options.destination.country,
          destination_postal: options.destination.postalCode || null,
          destination_city: options.destination.city || null,
          equipment_type: equipmentType,
          distance_km: distanceKm,
          min_eur: benchmarkData.minEur,
          avg_eur: benchmarkData.avgEur,
          max_eur: benchmarkData.maxEur,
          rate_per_km_eur: benchmarkData.ratePerKmEur,
          currency: 'EUR',
          sample_count: benchmarkData.sampleCount,
          confidence_score: benchmarkData.confidence,
          resolution,
          is_simulated: benchmarkData.isSimulated,
          raw_payload: { providers: benchmarkData.providers },
          cached_at: now,
          expires_at: expiresAt,
        });
      } catch (err) {
        console.warn('[RateIntelligenceService] Failed to persist benchmark snapshot:', err);
      }
    }

    return result;
  }

  /**
   * Retrieves rate intelligence for an existing load and updates its record props with benchmark metrics.
   */
  async getRateIntelligenceForLoad(
    companyId: string,
    loadId: string,
    options?: Partial<QueryRateIntelligenceOptions>
  ): Promise<SpotRateIntelligence> {
    const load = await this.recordsRepo.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const props = (load.props as Record<string, any>) || {};

    const origin = {
      country: props.origin_country || props.pickup_country || 'DE',
      postalCode:
        props.origin_postal ||
        props.pickup_postal ||
        props.origin_postal_code ||
        props.pickup_postal_code,
      city: props.origin_city || props.pickup_city,
      lat: props.origin_lat || props.pickup_lat,
      lon: props.origin_lon || props.pickup_lon,
    };

    const destination = {
      country: props.destination_country || props.delivery_country || 'FR',
      postalCode:
        props.destination_postal ||
        props.delivery_postal ||
        props.destination_postal_code ||
        props.delivery_postal_code,
      city: props.destination_city || props.delivery_city,
      lat: props.destination_lat || props.delivery_lat,
      lon: props.destination_lon || props.delivery_lon,
    };

    const equipmentType = props.equipment_type || props.equipment || 'curtainsider';
    const adrRequired = Boolean(props.adr || props.adr_required || props.hazmat);
    const shipperRevenueEur = Number(
      props.agreed_rate ??
        props.revenue_eur ??
        props.total_freight_amount ??
        props.billing_rate ??
        0
    );

    // Extract internal quote (all-in cost with BAF and accessorials, D-07)
    let lowestInternalQuoteEur = options?.lowestInternalQuoteEur;
    if (lowestInternalQuoteEur === undefined) {
      if (Array.isArray(props.quotes) && props.quotes.length > 0) {
        const quotesAllIn = props.quotes.map((q: any) => {
          const base = Number(q.quotedRateEur || q.quoted_rate || q.rate || 0);
          const baf = Number(q.bafEur || q.baf || 0);
          const acc = Number(q.accessorialsEur || q.accessorials || 0);
          return base + baf + acc;
        });
        lowestInternalQuoteEur = Math.min(...quotesAllIn);
      } else if (props.carrier_rate || props.carrier_cost_eur) {
        const base = Number(props.carrier_rate || props.carrier_cost_eur || 0);
        const baf = Number(props.baf_eur || 0);
        const acc = Number(props.accessorials_eur || 0);
        lowestInternalQuoteEur = base + baf + acc;
      }
    }

    const intelligence = await this.getCorridorRateIntelligence(companyId, {
      origin,
      destination,
      equipmentType,
      adrRequired,
      shipperRevenueEur,
      lowestInternalQuoteEur,
      loadId,
      ...options,
    });

    // Update load collection record props with rate intelligence summary
    try {
      await this.recordsRepo.updateRecord(loadId, companyId, {
        props: {
          ...props,
          spot_rate_avg_eur: intelligence.benchmark.avgEur,
          spot_margin_pct: intelligence.comparison.spotMarginPct,
          spot_arbitrage_delta_eur: intelligence.comparison.arbitrageDeltaEur,
          spot_semaphore: intelligence.comparison.semaphore,
          spot_recommended_rate_eur: intelligence.comparison.recommendedPostRateEur,
          spot_is_simulated: intelligence.metadata.isSimulated,
          spot_benchmark_updated_at: intelligence.metadata.cachedAt,
        },
      });
    } catch (err) {
      console.warn(`[RateIntelligenceService] Failed to update load ${loadId} props:`, err);
    }

    return intelligence;
  }

  /**
   * Invalidates corridor benchmarks in cache.
   */
  async invalidateCorridorCache(companyId: string, corridorKey?: string): Promise<void> {
    const prefix = corridorKey
      ? `spot_rate:${companyId}:${corridorKey}:`
      : `spot_rate:${companyId}:`;

    for (const key of this.memoryCache.keys()) {
      if (key.startsWith(prefix)) {
        this.memoryCache.delete(key);
      }
    }

    try {
      if (redisClient.isOpen) {
        const keys = await redisClient.keys(`${prefix}*`);
        if (keys && keys.length > 0) {
          await redisClient.del(keys);
        }
      }
    } catch (err) {
      console.warn(`[RateIntelligenceService] Redis cache invalidation error:`, err);
    }
  }

  private calculateComparisonMetrics(
    spotAvgEur: number,
    options: QueryRateIntelligenceOptions
  ): SpotRateIntelligence['comparison'] {
    const shipperRevenueEur = options.shipperRevenueEur ?? 0;
    const { netMarginEur: spotMarginEur, marginPct: spotMarginPct } =
      this.marginService.calculateMargin(shipperRevenueEur, spotAvgEur);

    let lowestInternalQuoteEur = options.lowestInternalQuoteEur;
    if (options.internalQuoteComponents) {
      const comp = options.internalQuoteComponents;
      const allIn = (comp.baseRateEur || 0) + (comp.bafEur || 0) + (comp.accessorialsEur || 0);
      if (allIn > 0) {
        lowestInternalQuoteEur = allIn;
      }
    }

    let arbitrageDeltaEur: number | undefined = undefined;
    if (lowestInternalQuoteEur !== undefined && lowestInternalQuoteEur > 0) {
      arbitrageDeltaEur = Math.round((lowestInternalQuoteEur - spotAvgEur) * 100) / 100;
    }

    const semaphore = evaluateSemaphore(spotMarginPct, arbitrageDeltaEur);
    const recommendedPostRateEur = spotAvgEur;
    const thresholdPct = options.minMarginThresholdPct ?? 15.0;
    const maxTenderCapEur = calculateCeilingCap(shipperRevenueEur, thresholdPct);
    const ceilingBreached = shipperRevenueEur > 0 && spotAvgEur > maxTenderCapEur;

    return {
      shipperRevenueEur,
      spotMarginEur,
      spotMarginPct,
      lowestInternalQuoteEur,
      arbitrageDeltaEur,
      semaphore,
      recommendedPostRateEur,
      maxTenderCapEur,
      ceilingBreached,
    };
  }

  private recomputeComparison(
    cached: SpotRateIntelligence,
    options: QueryRateIntelligenceOptions
  ): SpotRateIntelligence {
    const comparison = this.calculateComparisonMetrics(cached.benchmark.avgEur, options);
    return {
      ...cached,
      comparison,
    };
  }

  private async getCachedBenchmark(cacheKey: string): Promise<SpotRateIntelligence | null> {
    try {
      if (redisClient.isOpen) {
        const raw = await redisClient.get(cacheKey);
        if (raw) {
          return JSON.parse(raw);
        }
      }
    } catch {
      // Fall through to memory cache
    }

    const mem = this.memoryCache.get(cacheKey);
    if (mem && mem.expiresAt > Date.now()) {
      return mem.data;
    }
    return null;
  }

  private async setCachedBenchmark(
    cacheKey: string,
    data: SpotRateIntelligence
  ): Promise<void> {
    this.memoryCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
    });

    try {
      if (redisClient.isOpen) {
        await redisClient.setEx(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(data));
      }
    } catch (err) {
      console.warn(`[RateIntelligenceService] Redis setEx error:`, err);
    }
  }
}

export const rateIntelligenceService = new RateIntelligenceService();
