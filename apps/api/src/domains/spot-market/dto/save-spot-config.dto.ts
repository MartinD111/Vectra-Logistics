import { z } from 'zod';

export const SaveSpotConfigSchema = z.object({
  environment: z.enum(['mock', 'sandbox', 'production']).default('mock'),
  is_enabled: z.boolean().default(true),
  credentials: z.record(z.string(), z.unknown()).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

export type SaveSpotConfigDto = z.infer<typeof SaveSpotConfigSchema>;
