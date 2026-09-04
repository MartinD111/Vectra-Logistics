import { z } from 'zod';

export const AssignEquipmentSchema = z.object({
  carrier_name: z.string().optional().nullable(),
  carrier_email: z.string().email().optional().nullable().or(z.literal('')),
  driver_name: z.string().optional().nullable(),
  driver_email: z.string().email().optional().nullable().or(z.literal('')),
  tractor_plate: z.string().optional().nullable(),
  trailer_plate: z.string().optional().nullable(),
  client_id: z.string().uuid().optional().nullable(),
  agreed_rate: z.number().nonnegative().optional().nullable(),
});

export type AssignEquipmentDto = z.infer<typeof AssignEquipmentSchema>;

export const ReportExceptionSchema = z.object({
  exception_type: z.enum([
    'delay',
    'breakdown',
    'accident',
    'aetr_violation',
    'route_deviation',
    'weather',
    'custom',
  ]),
  severity: z.enum(['warning', 'critical']).default('warning'),
  description: z.string().min(1, 'Description is required'),
  location: z.string().optional().nullable(),
});

export type ReportExceptionDto = z.infer<typeof ReportExceptionSchema>;

export const CreateWebhookSubscriptionSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  url: z.string().url('A valid URL is required'),
  events: z.array(z.string()).min(1).default(['dispatch.*']),
  secret: z.string().optional(),
});

export type CreateWebhookSubscriptionDto = z.infer<typeof CreateWebhookSubscriptionSchema>;

export const UpdateWebhookSubscriptionSchema = z.object({
  name: z.string().min(1).optional(),
  url: z.string().url().optional(),
  events: z.array(z.string()).min(1).optional(),
  enabled: z.boolean().optional(),
  secret: z.string().optional(),
});

export type UpdateWebhookSubscriptionDto = z.infer<typeof UpdateWebhookSubscriptionSchema>;
