import { z } from 'zod';

export const SaveMetricSchema = z.object({
  name: z.string().min(1, 'Metric name is required'),
  key: z.string().min(1, 'Metric key is required'),
  value: z.unknown(),
  unit: z.string().optional().nullable(),
  source: z.enum(['calculated', 'reported', 'estimated', 'missing']).optional().default('reported'),
  quality_status: z.enum(['exact', 'estimated', 'stale', 'missing']).optional().default('exact'),
  period: z.enum(['daily', 'weekly', 'monthly', 'total']).optional().default('total'),
  remediation_hint: z.string().optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional()
});

export type SaveMetricDto = z.infer<typeof SaveMetricSchema>;
