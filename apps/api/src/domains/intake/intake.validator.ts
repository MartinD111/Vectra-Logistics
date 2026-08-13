import { z } from 'zod';

export const AnalyzeIntakeSchema = z.object({
  text: z.string().min(1, 'Intake text is required'),
  parsedData: z.string().optional(), // Stringified JSON from client (e.g. parsed Excel)
});

export type AnalyzeIntakeDto = z.infer<typeof AnalyzeIntakeSchema>;
