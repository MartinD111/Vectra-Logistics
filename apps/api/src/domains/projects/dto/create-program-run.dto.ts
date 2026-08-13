import { z } from 'zod';

export const CreateProgramRunSchema = z.object({
  program_id: z.string().uuid(),
  status: z.enum(['pending', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled']).optional().default('pending'),
  input_data: z.record(z.string(), z.unknown()).optional().default({}),
  output_data: z.record(z.string(), z.unknown()).optional().default({}),
  error_details: z.record(z.string(), z.unknown()).nullable().optional(),
  started_at: z.string().datetime().nullable().optional(),
});

export type CreateProgramRunDto = z.infer<typeof CreateProgramRunSchema>;
