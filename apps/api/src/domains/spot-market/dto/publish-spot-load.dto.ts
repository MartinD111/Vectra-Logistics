import { z } from 'zod';

export const PublishSpotLoadSchema = z.object({
  providers: z.array(z.enum(['timocom', 'transporeon'])).optional(),
  overridePriceEur: z.coerce.number().positive().optional(),
  notes: z.string().max(500).optional(),
  force: z.coerce.boolean().default(false),
});

export const WithdrawSpotLoadSchema = z.object({
  reason: z.string().max(255).optional(),
  provider: z.enum(['timocom', 'transporeon']).optional(),
});

export type PublishSpotLoadDto = z.infer<typeof PublishSpotLoadSchema>;
export type WithdrawSpotLoadDto = z.infer<typeof WithdrawSpotLoadSchema>;
