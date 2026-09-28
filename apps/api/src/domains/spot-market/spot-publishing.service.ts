import { decryptSecret } from '../../core/crypto/secretBox';
import { AppError } from '../../core/errors/AppError';
import { emitToRoom } from '../../core/realtime/bus';
import { recordsRepository } from '../records/records.repository';
import { rateIntelligenceService, RateIntelligenceService } from './rate-intelligence.service';
import { spotMarketRepository, SpotMarketRepository } from './spot-market.repository';
import {
  SpotProvider,
  SpotMarketPostingRow,
  SpotMarketPostingPublic,
  SpotFreightOfferPayload,
  AutoPublishEvaluationResult,
  PublishSpotLoadOptions,
} from './spot-market.types';
import { ISpotProviderAdapter } from './adapters/spot-provider.adapter';
import { timocomAdapter } from './adapters/timocom.adapter';
import { transporeonAdapter } from './adapters/transporeon.adapter';

export class SpotPublishingService {
  private adapters: Record<SpotProvider, ISpotProviderAdapter> = {
    timocom: timocomAdapter,
    transporeon: transporeonAdapter,
  };

  constructor(
    private spotRepo: SpotMarketRepository = spotMarketRepository,
    private recordsRepo: typeof recordsRepository = recordsRepository,
    private rateService: RateIntelligenceService = rateIntelligenceService
  ) {}

  private toPublicPosting(row: SpotMarketPostingRow): SpotMarketPostingPublic {
    return {
      id: row.id,
      load_id: row.load_id,
      provider: row.provider,
      external_posting_id: row.external_posting_id,
      posted_rate_eur: row.posted_rate_eur ? Number(row.posted_rate_eur) : null,
      currency: row.currency,
      status: row.status,
      expires_at: row.expires_at ? row.expires_at.toISOString() : null,
      error_message: row.error_message,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  private resolveCredentials(credentialsEnc?: string | null): unknown {
    if (!credentialsEnc) return {};
    try {
      const decrypted = decryptSecret(credentialsEnc);
      return JSON.parse(decrypted);
    } catch (err) {
      console.warn('[SpotPublishingService] Failed to decrypt provider credentials:', err);
      return {};
    }
  }

  /**
   * Publishes an unmatched load to external freight exchanges (SPOT-03).
   * Verifies margin safety gate (D-03), determines posting price (D-04),
   * executes multi-exchange dispatch in parallel (D-02), and updates load state (D-06).
   */
  async publishLoadToSpot(
    companyId: string,
    loadId: string,
    options: PublishSpotLoadOptions = {}
  ): Promise<{
    success: boolean;
    status: 'published' | 'blocked_margin' | 'unconfigured' | 'error';
    reason?: string;
    postings: SpotMarketPostingPublic[];
    spotPostedRateEur?: number;
    error?: string;
  }> {
    const load = await this.recordsRepo.findRecord(loadId, companyId);
    if (!load) {
      throw new AppError(404, `Load ${loadId} not found`);
    }

    const props = (load.props as Record<string, any>) || {};

    // 1. Strict Margin Semaphore Gate (D-03)
    let rateIntelligence = null;
    try {
      rateIntelligence = await this.rateService.getRateIntelligenceForLoad(companyId, loadId);
    } catch (rateErr) {
      console.warn(`[SpotPublishingService] Rate intelligence lookup warning for load ${loadId}:`, rateErr);
    }

    if (rateIntelligence && rateIntelligence.comparison.semaphore === 'unfavorable' && !options.force) {
      // Unfavorable margin (margin < 10% or negative): halt auto-publishing and route to manual review
      await this.recordsRepo.updateRecord(loadId, companyId, {
        props: {
          ...props,
          approval_status: 'pending_review',
          approval_reason: 'SPOT_MARGIN_VIOLATION',
          tender_status: 'manual_review',
        },
      });

      emitToRoom(`company:${companyId}`, 'tendering:margin_violation', {
        loadId,
        reason: 'SPOT_MARGIN_VIOLATION',
        semaphore: 'unfavorable',
        spotMarginPct: rateIntelligence.comparison.spotMarginPct,
        recommendedRate: rateIntelligence.comparison.recommendedPostRateEur,
        shipperRevenue: rateIntelligence.comparison.shipperRevenueEur,
      });

      return {
        success: false,
        status: 'blocked_margin',
        reason: 'Unfavorable spot margin semaphore (< 10%). Load routed to manual review to protect margin.',
        postings: [],
        spotPostedRateEur: rateIntelligence.comparison.recommendedPostRateEur,
      };
    }

    // 2. Price Determination (D-04)
    let postedPrice: number | undefined = options.overridePriceEur;
    if (postedPrice === undefined && rateIntelligence) {
      let recPrice = rateIntelligence.comparison.recommendedPostRateEur;
      if (rateIntelligence.comparison.maxTenderCapEur > 0) {
        recPrice = Math.min(recPrice, rateIntelligence.comparison.maxTenderCapEur);
      }
      postedPrice = recPrice;
    }
    if (postedPrice !== undefined) {
      postedPrice = Math.round(postedPrice * 100) / 100;
    }

    // 3. Provider Configuration Resolution (D-02)
    const configs = await this.spotRepo.listConfigs(companyId);
    let eligibleConfigs = configs.filter((c) => c.is_enabled && (c.status === 'connected' || c.environment === 'mock'));

    if (options.providers && options.providers.length > 0) {
      const allowed = new Set(options.providers);
      eligibleConfigs = eligibleConfigs.filter((c) => allowed.has(c.provider));
    }

    if (eligibleConfigs.length === 0) {
      return {
        success: false,
        status: 'unconfigured',
        reason: 'No connected or active spot market providers available for auto-publishing',
        postings: [],
      };
    }

    // 4. Construct Freight Offer Payload
    const origin = {
      country: String(props.origin_country || props.pickup_country || 'DE'),
      postalCode: props.origin_postal || props.pickup_postal || props.origin_postal_code || undefined,
      city: props.origin_city || props.pickup_city || undefined,
      address: props.origin_address || props.pickup_address || undefined,
      lat: props.origin_lat || props.pickup_lat ? Number(props.origin_lat || props.pickup_lat) : undefined,
      lon: props.origin_lon || props.pickup_lon ? Number(props.origin_lon || props.pickup_lon) : undefined,
    };

    const destination = {
      country: String(props.destination_country || props.delivery_country || 'FR'),
      postalCode: props.destination_postal || props.delivery_postal || props.destination_postal_code || undefined,
      city: props.destination_city || props.delivery_city || undefined,
      address: props.destination_address || props.delivery_address || undefined,
      lat: props.destination_lat || props.delivery_lat ? Number(props.destination_lat || props.delivery_lat) : undefined,
      lon: props.destination_lon || props.delivery_lon ? Number(props.destination_lon || props.delivery_lon) : undefined,
    };

    const offerPayload: SpotFreightOfferPayload = {
      loadId,
      origin,
      destination,
      pickupDate: props.pickup_date || props.scheduled_pickup || undefined,
      deliveryDate: props.delivery_date || props.scheduled_delivery || undefined,
      equipmentType: String(props.equipment_type || props.equipment || 'curtainsider'),
      adrRequired: Boolean(props.adr || props.adr_required || props.hazmat),
      weightKg: props.weight_kg ? Number(props.weight_kg) : (props.weight ? Number(props.weight) : undefined),
      volumeM3: props.volume_m3 ? Number(props.volume_m3) : undefined,
      loadingMeters: props.loading_meters ? Number(props.loading_meters) : undefined,
      priceEur: postedPrice,
      notes: options.notes || props.notes || undefined,
    };

    // 5. Parallel Multi-Exchange Dispatch (D-02, D-05)
    const publishPromises = eligibleConfigs.map(async (config) => {
      const adapter = this.adapters[config.provider];
      const credentials = this.resolveCredentials(config.credentials_enc);
      const result = await adapter.publishFreightOffer(credentials, config.environment, offerPayload);

      // Persist posting record in database
      const row = await this.spotRepo.createPosting(companyId, {
        load_id: loadId,
        provider: config.provider,
        external_posting_id: result.externalPostingId || `PENDING-${Date.now()}`,
        posted_rate_eur: postedPrice ?? null,
        currency: 'EUR',
        status: result.success ? 'published' : 'withdrawn',
        expires_at: result.expiresAt ? new Date(result.expiresAt) : new Date(Date.now() + 24 * 3600 * 1000),
        payload_snapshot: {
          origin: offerPayload.origin,
          destination: offerPayload.destination,
          equipmentType: offerPayload.equipmentType,
          adrRequired: offerPayload.adrRequired,
          priceEur: postedPrice,
          environment: config.environment,
          details: result.details || {},
        },
        error_message: result.error || null,
      });

      return { result, row };
    });

    const settled = await Promise.allSettled(publishPromises);
    const successfulPostings: SpotMarketPostingPublic[] = [];

    for (const res of settled) {
      if (res.status === 'fulfilled' && res.value.result.success) {
        successfulPostings.push(this.toPublicPosting(res.value.row));
      }
    }

    if (successfulPostings.length === 0) {
      return {
        success: false,
        status: 'error',
        reason: 'All spot market provider publications failed',
        postings: [],
      };
    }

    // 6. Update Load State (D-06)
    await this.recordsRepo.updateRecord(loadId, companyId, {
      props: {
        ...props,
        tender_status: 'spot_market',
        approval_status: 'approved',
        approval_reason: 'SPOT_PUBLISHED',
        spot_published_at: new Date().toISOString(),
        spot_active_postings_count: successfulPostings.length,
        spot_posted_rate_eur: postedPrice,
      },
    });

    emitToRoom(`company:${companyId}`, 'tendering:spot_published', {
      loadId,
      postings: successfulPostings,
      postedPriceEur: postedPrice,
    });

    return {
      success: true,
      status: 'published',
      postings: successfulPostings,
      spotPostedRateEur: postedPrice,
    };
  }

  /**
   * Automatically withdraws active spot postings across external exchanges (D-07).
   * Called when a load is accepted by internal carrier, manually assigned, or cancelled.
   */
  async withdrawLoadFromSpot(
    companyId: string,
    loadId: string,
    reason: string = 'MANUAL_WITHDRAWAL'
  ): Promise<{ success: boolean; withdrawnCount: number }> {
    const activePostings = await this.spotRepo.findActivePostingsByLoad(companyId, loadId);
    if (activePostings.length === 0) {
      return { success: true, withdrawnCount: 0 };
    }

    const configs = await this.spotRepo.listConfigs(companyId);
    const configMap = new Map(configs.map((c) => [c.provider, c]));

    const withdrawPromises = activePostings.map(async (posting) => {
      const adapter = this.adapters[posting.provider];
      const cfg = configMap.get(posting.provider);
      const env = cfg?.environment || 'mock';
      const credentials = this.resolveCredentials(cfg?.credentials_enc);

      try {
        await adapter.withdrawFreightOffer(credentials, env, posting.external_posting_id);
      } catch (err) {
        console.warn(`[SpotPublishingService] Provider withdrawal failed for ${posting.provider} / ${posting.external_posting_id}:`, err);
      }
    });

    await Promise.allSettled(withdrawPromises);

    // Transition all active postings for this load to 'withdrawn'
    await this.spotRepo.withdrawActivePostingsForLoad(companyId, loadId);

    // Update load record properties
    const load = await this.recordsRepo.findRecord(loadId, companyId);
    if (load) {
      const props = (load.props as Record<string, any>) || {};
      await this.recordsRepo.updateRecord(loadId, companyId, {
        props: {
          ...props,
          spot_active_postings_count: 0,
        },
      });
    }

    emitToRoom(`company:${companyId}`, 'tendering:spot_withdrawn', {
      loadId,
      reason,
      withdrawnCount: activePostings.length,
    });

    return {
      success: true,
      withdrawnCount: activePostings.length,
    };
  }

  /**
   * Evaluates and handles waterfall exhaustion handoff to spot market (D-01).
   */
  async handleWaterfallExhaustion(
    companyId: string,
    loadId: string
  ): Promise<AutoPublishEvaluationResult> {
    const load = await this.recordsRepo.findRecord(loadId, companyId);
    if (!load) {
      return { eligible: false, status: 'error', reason: `Load ${loadId} not found` };
    }

    const props = (load.props as Record<string, any>) || {};

    // Check load-level opt out
    if (props.auto_spot_publish === false) {
      return {
        eligible: false,
        status: 'disabled',
        reason: 'Auto spot publishing explicitly disabled on load record',
      };
    }

    // Check if any active spot provider is connected
    const configs = await this.spotRepo.listConfigs(companyId);
    const activeConfigs = configs.filter((c) => c.is_enabled && (c.status === 'connected' || c.environment === 'mock'));

    if (activeConfigs.length === 0) {
      return {
        eligible: false,
        status: 'unconfigured',
        reason: 'No connected spot market providers configured for workspace',
      };
    }

    // Check workspace-level opt out if specified in settings
    const anyAutoPublishDisabled = activeConfigs.every(
      (c) => (c.settings_json as any)?.auto_publish === false
    );
    if (anyAutoPublishDisabled) {
      return {
        eligible: false,
        status: 'disabled',
        reason: 'Auto spot publishing disabled in exchange settings',
      };
    }

    const publishRes = await this.publishLoadToSpot(companyId, loadId);

    if (publishRes.status === 'blocked_margin') {
      return {
        eligible: false,
        status: 'blocked_margin',
        reason: publishRes.reason,
        marginSemaphore: 'unfavorable',
        spotPostedRateEur: publishRes.spotPostedRateEur,
      };
    }

    if (publishRes.success && publishRes.status === 'published') {
      return {
        eligible: true,
        status: 'published',
        postings: publishRes.postings,
        spotPostedRateEur: publishRes.spotPostedRateEur,
      };
    }

    return {
      eligible: false,
      status: publishRes.status,
      reason: publishRes.reason || publishRes.error,
    };
  }
}

export const spotPublishingService = new SpotPublishingService();
