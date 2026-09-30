import { z } from 'zod';

export const StartWaterfallSchema = z.object({
  timeoutMinutes: z.number().int().positive().optional(),
  equipmentRequired: z.string().optional(),
  adrRequired: z.boolean().optional(),
  rankingPreset: z.string().optional(),
  rankingWeights: z
    .object({
      weight_on_time: z.number().min(0).max(1).optional(),
      weight_acceptance: z.number().min(0).max(1).optional(),
      weight_cost: z.number().min(0).max(1).optional(),
      weightOnTime: z.number().min(0).max(1).optional(),
      weightAcceptance: z.number().min(0).max(1).optional(),
      weightCost: z.number().min(0).max(1).optional(),
    })
    .optional(),
});

export type StartWaterfallDto = z.infer<typeof StartWaterfallSchema>;
