import { z } from 'zod';

const colorField = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'must be a hex color like #16a34a').nullable().optional();

export const UpdateSettingsSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  header_title: z.string().trim().max(120).nullable().optional(),
  logo_url: z.string().url().nullable().optional(),
  primary_color: colorField,
  accent_color: colorField,
  theme: z.record(z.string(), z.unknown()).optional(),
  locale: z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, 'must be a BCP-47 locale').optional(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'must be a three-letter ISO currency').optional(),
  enabled_modules: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
}).refine((value) => Object.keys(value).length > 0, 'Provide at least one setting');

export type UpdateSettingsDto = z.infer<typeof UpdateSettingsSchema>;
