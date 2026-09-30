import axios from 'axios';
import { redisClient } from '../../core/db/redis';
import { tenderingRepository } from './tendering.repository';
import { RankCarriersDto } from './dto/rank-carriers.dto';
import { CandidateCarrierQuote, RankCarriersResponse, RankedCarrier, RankingWeights } from './tendering.types';
import { resolveAndNormalizeWeights } from './tendering.constants';

const ENGINE_URL = process.env.MATCHING_ENGINE_URL || 'http://matching-engine:8000';
const CACHE_TTL_SECONDS = 900; // 15 minutes (D-12)

interface MemoryCacheEntry {
  data: RankCarriersResponse;
  expiresAt: number;
}

export class CarrierRankingService {
  // In-memory fallback cache when Redis is disconnected or during tests
  private memoryCache = new Map<string, MemoryCacheEntry>();

  /**
   * Evaluates, scores, and ranks candidate carriers for a given load specification.
   */
  async rankCarriersForLoad(
    companyId: string,
    options: RankCarriersDto
  ): Promise<RankCarriersResponse> {
    const resolvedProfile = resolveAndNormalizeWeights(options.rankingPreset, {
      weight_on_time: options.weightOnTime,
      weight_acceptance: options.weightAcceptance,
      weight_cost: options.weightCost,
    });
    const { weights, preset } = resolvedProfile;

    const cacheKey = `tendering:rank:${companyId}:${options.loadId}:${preset}:${weights.weight_on_time}:${weights.weight_acceptance}:${weights.weight_cost}`;

    // 1. Check Redis / Memory Cache (D-12)
    const cached = await this.getCachedRankings(cacheKey);
    if (cached) {
      return cached;
    }

    // 2. Pre-filter candidate carriers from Postgres (D-15)
    let candidates = await tenderingRepository.findEligibleCarriers(companyId, {
      equipmentType: options.equipmentRequired,
      adrRequired: options.adrRequired,
      carrierIds: options.candidateCarrierIds,
    });

    // Merge caller-provided quote overrides if present
    if (options.quotes && options.quotes.length > 0) {
      const quoteMap = new Map(options.quotes.map((q) => [q.carrierId, q]));
      for (const cand of candidates) {
        const customQuote = quoteMap.get(cand.carrierId);
        if (customQuote) {
          cand.quotedRateEur = customQuote.quotedRateEur;
          if (customQuote.carrierName) cand.carrierName = customQuote.carrierName;
          if (customQuote.scac) cand.scac = customQuote.scac;
          if (customQuote.lifetimeVolume !== undefined) cand.lifetimeVolume = customQuote.lifetimeVolume;
          if (customQuote.lastTenderedAt) cand.lastTenderedAt = customQuote.lastTenderedAt;
          if (customQuote.onboardedAt) cand.onboardedAt = customQuote.onboardedAt;
        }
      }

      // Add any custom candidates provided exclusively via quotes
      for (const quote of options.quotes) {
        if (!candidates.some((c) => c.carrierId === quote.carrierId)) {
          candidates.push({
            carrierId: quote.carrierId,
            carrierName: quote.carrierName || `Carrier ${quote.carrierId.slice(0, 8)}`,
            scac: quote.scac,
            quotedRateEur: quote.quotedRateEur,
            lifetimeVolume: quote.lifetimeVolume || 0,
            onboardedAt: quote.onboardedAt,
            lastTenderedAt: quote.lastTenderedAt,
          });
        }
      }
    }

    if (candidates.length === 0) {
      const emptyResult: RankCarriersResponse = {
        load_id: options.loadId,
        corridor: options.corridor,
        exploration_triggered: false,
        ranked_carriers: [],
      };
      await this.setCachedRankings(cacheKey, emptyResult);
      return emptyResult;
    }

    // 3. Enrich candidates with lifetime volume and last tender date
    const lifetimeStats = await tenderingRepository.getCarrierLifetimeStats(companyId);
    for (const cand of candidates) {
      const stats = lifetimeStats.get(cand.carrierId) || (cand.scac ? lifetimeStats.get(cand.scac) : undefined);
      if (stats) {
        if (cand.lifetimeVolume === undefined || cand.lifetimeVolume === 0) {
          cand.lifetimeVolume = stats.lifetimeVolume;
        }
        if (!cand.lastTenderedAt && stats.lastTenderedAt) {
          cand.lastTenderedAt = stats.lastTenderedAt;
        }
      }
    }

    // 4. Retrieve historical transactions for rolling 90-day window (D-03)
    const scacList = candidates.map((c) => c.scac).filter(Boolean) as string[];
    const historicalEvents = await tenderingRepository.getCarrierHistoricalEvents(
      companyId,
      scacList,
      90
    );

    // 5. Invoke Python Matching Engine
    let response: RankCarriersResponse;
    try {
      const enginePayload = {
        load_id: options.loadId,
        target_rate_eur: options.targetRateEur,
        corridor: options.corridor,
        candidates: candidates.map((c) => ({
          carrier_id: c.carrierId,
          carrier_name: c.carrierName,
          scac: c.scac,
          quoted_rate_eur: c.quotedRateEur,
          lifetime_volume: c.lifetimeVolume || 0,
          onboarded_at: c.onboardedAt,
          last_tendered_at: c.lastTenderedAt,
          historical_metrics: c.historicalMetrics,
        })),
        historical_events: historicalEvents,
        weight_on_time: weights.weight_on_time,
        weight_acceptance: weights.weight_acceptance,
        weight_cost: weights.weight_cost,
        epsilon: options.epsilon ?? 0.10,
        seed: options.seed || options.loadId,
      };

      const { data } = await axios.post<RankCarriersResponse>(
        `${ENGINE_URL}/rank-carriers`,
        enginePayload,
        { timeout: 10000 }
      );
      response = data;
    } catch (err) {
      console.warn(
        `[CarrierRankingService] Python engine unreachable (${(err as Error).message}), executing heuristic fallback.`
      );
      response = this.heuristicFallbackRanking(options, candidates, weights);
    }

    // 6. Cache result with 15-minute TTL (D-12)
    await this.setCachedRankings(cacheKey, response);
    return response;
  }

  /**
   * Resilient fallback ranking if the Python engine is temporarily offline.
   */
  private heuristicFallbackRanking(
    options: RankCarriersDto,
    candidates: CandidateCarrierQuote[],
    weights: RankingWeights = {
      weight_on_time: 0.4,
      weight_acceptance: 0.35,
      weight_cost: 0.25,
    }
  ): RankCarriersResponse {
    const target = options.targetRateEur || 1000.0;
    const sorted = [...candidates].sort((a, b) => {
      // Sort by cost ASC, then lifetime volume DESC
      if (a.quotedRateEur !== b.quotedRateEur) {
        return a.quotedRateEur - b.quotedRateEur;
      }
      return (b.lifetimeVolume || 0) - (a.lifetimeVolume || 0);
    });

    const rankedCarriers: RankedCarrier[] = sorted.map((cand, idx) => {
      const ratio = cand.quotedRateEur / target;
      let costScore = 75.0;
      if (ratio <= 1.0) costScore = 100.0;
      else if (ratio >= 1.4) costScore = 0.0;
      else costScore = Math.max(0, 100.0 - ((ratio - 1.0) / 0.4) * 100.0);

      const composite = Math.round(
        costScore * weights.weight_cost +
        75.0 * weights.weight_on_time +
        75.0 * weights.weight_acceptance
      );

      return {
        carrier_id: cand.carrierId,
        carrier_name: cand.carrierName,
        scac: cand.scac,
        rank: idx + 1,
        composite_score: composite,
        sub_scores: {
          on_time_score: 75.0,
          acceptance_score: 75.0,
          cost_score: Math.round(costScore),
        },
        is_exploration: false,
        disqualified: false,
        disqualification_reason: null,
        metrics_summary: {
          total_tenders: 0,
          accepted_tenders: 0,
          acceptance_rate: 0.75,
          completed_loads: cand.lifetimeVolume || 0,
          on_time_deliveries: cand.lifetimeVolume || 0,
          on_time_rate: 0.75,
          lane_experience_count: 0,
        },
      };
    });

    return {
      load_id: options.loadId,
      corridor: options.corridor,
      exploration_triggered: false,
      ranked_carriers: rankedCarriers,
    };
  }

  /**
   * Event-driven cache invalidation (D-12):
   * Clears rankings when EDI 990 responses or EDI 214 delivery milestones are recorded.
   */
  async invalidateCarrierCache(companyId: string, carrierScacOrId?: string): Promise<void> {
    const prefix = `tendering:rank:${companyId}:`;

    // Clear local in-memory cache matching company
    for (const key of this.memoryCache.keys()) {
      if (key.startsWith(prefix)) {
        this.memoryCache.delete(key);
      }
    }

    // Clear Redis keys matching company prefix
    try {
      if (redisClient.isOpen) {
        const keys = await redisClient.keys(`${prefix}*`);
        if (keys && keys.length > 0) {
          await redisClient.del(keys);
        }
      }
    } catch (err) {
      console.warn(`[CarrierRankingService] Redis invalidation warning: ${(err as Error).message}`);
    }
  }

  private async getCachedRankings(cacheKey: string): Promise<RankCarriersResponse | null> {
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

  private async setCachedRankings(
    cacheKey: string,
    data: RankCarriersResponse
  ): Promise<void> {
    // Save to memory cache
    this.memoryCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000,
    });

    // Save to Redis if available
    try {
      if (redisClient.isOpen) {
        await redisClient.setEx(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(data));
      }
    } catch (err) {
      console.warn(`[CarrierRankingService] Redis setEx error: ${(err as Error).message}`);
    }
  }
}

export const carrierRankingService = new CarrierRankingService();
