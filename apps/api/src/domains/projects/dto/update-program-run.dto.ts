import { z } from 'zod';

export const UpdateProgramRunSchema = z.object({
  status: z.enum(['pending', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled']).optional(),
  output_data: z.record(z.string(), z.unknown()).optional(),
  error_details: z.record(z.string(), z.unknown()).nullable().optional(),
  started_at: z.string().datetime().nullable().optional(),
  completed_at: z.string().datetime().nullable().optional(),
});

export type UpdateProgramRunDto = z.infer<typeof UpdateProgramRunSchema>;
