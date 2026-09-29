import { z } from 'zod';

export const CreateProjectMetricSchema = z.object({
  name: z.string().trim().min(1, 'Metric name required').max(120),
  value: z.unknown().optional().default({}),
  source: z.string().trim().min(1).max(80).optional().default('automated'),
  program_run_id: z.string().uuid().nullable().optional(),
});
