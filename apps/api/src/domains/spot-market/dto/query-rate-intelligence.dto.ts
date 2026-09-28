import { z } from 'zod';

export const QueryCorridorRateSchema = z.object({
  originCountry: z.string().min(2).max(10).transform((s) => s.toUpperCase().trim()),
  originPostal: z.string().optional(),
  originCity: z.string().optional(),
  destCountry: z.string().min(2).max(10).transform((s) => s.toUpperCase().trim()),
  destPostal: z.string().optional(),
  destCity: z.string().optional(),
  equipmentType: z.string().default('curtainsider'),
  adrRequired: z.coerce.boolean().optional(),
  shipperRevenue: z.coerce.number().positive().optional(),
  internalQuote: z.coerce.number().positive().optional(),
  force: z.coerce.boolean().default(false),
  baseRatePerKm: z.coerce.number().min(0.5).max(5.0).optional(),
  volatilityPct: z.coerce.number().min(0.01).max(0.5).optional(),
});

export const QueryLoadRateSchema = z.object({
  force: z.coerce.boolean().default(false),
  baseRatePerKm: z.coerce.number().min(0.5).max(5.0).optional(),
  volatilityPct: z.coerce.number().min(0.01).max(0.5).optional(),
});

export const QueryBenchmarkHistorySchema = z.object({
  corridorKey: z.string().min(3),
  equipmentType: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
});

export type QueryCorridorRateDto = z.infer<typeof QueryCorridorRateSchema>;
export type QueryLoadRateDto = z.infer<typeof QueryLoadRateSchema>;
export type QueryBenchmarkHistoryDto = z.infer<typeof QueryBenchmarkHistorySchema>;
