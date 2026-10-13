import { z } from 'zod';

export const CandidateQuoteInputSchema = z.object({
  carrierId: z.string().min(1),
  carrierName: z.string().optional(),
  scac: z.string().optional(),
  quotedRateEur: z.number().positive(),
  lifetimeVolume: z.number().nonnegative().optional(),
  lastTenderedAt: z.string().optional(),
  onboardedAt: z.string().optional(),
});

export const RankCarriersSchema = z.object({
  loadId: z.string().min(1),
  targetRateEur: z.number().positive().optional(),
  corridor: z.string().optional(),
  equipmentRequired: z.string().optional(),
  adrRequired: z.boolean().optional(),
  rankingPreset: z.string().optional(),
  weightOnTime: z.number().min(0).max(1).optional(),
  weightAcceptance: z.number().min(0).max(1).optional(),
  weightCost: z.number().min(0).max(1).optional(),
  epsilon: z.number().min(0).max(1).optional(),
  seed: z.string().optional(),
  candidateCarrierIds: z.array(z.string().min(1)).optional(),
  quotes: z.array(CandidateQuoteInputSchema).optional(),
});

export type RankCarriersDto = z.infer<typeof RankCarriersSchema>;
export type CandidateQuoteInput = z.infer<typeof CandidateQuoteInputSchema>;
