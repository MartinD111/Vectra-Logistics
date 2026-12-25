import { z } from 'zod';

export const DRIVER_FAILURE_REASONS = [
  'recipient_absent',
  'address_issue',
  'damaged_goods',
  'refused',
  'dock_closed',
  'other',
] as const;

export const DRIVER_STOP_ACTIONS = [
  'arrived',
  'picked_up',
  'delivered',
  'failed',
] as const;

const IdempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'idempotency_key must be at least 8 characters')
  .max(128, 'idempotency_key must be at most 128 characters')
  .regex(/^[A-Za-z0-9_.:-]+$/, 'idempotency_key contains invalid characters');

const OptionalIsoDateSchema = z
  .string()
  .datetime({ offset: true })
  .optional()
  .nullable();

export const DriverStopActionSchema = z
  .object({
    action: z.enum(DRIVER_STOP_ACTIONS),
    idempotency_key: IdempotencyKeySchema,
    note: z.string().trim().max(500).optional().nullable(),
    failure_reason: z.enum(DRIVER_FAILURE_REASONS).optional().nullable(),
    client_recorded_at: OptionalIsoDateSchema,
  })
  .superRefine((val, ctx) => {
    if (val.action === 'failed' && !val.failure_reason && !val.note) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['failure_reason'],
        message: 'Failure reason or note is required when marking a stop as failed',
      });
    }
  });

export type DriverStopActionDto = z.infer<typeof DriverStopActionSchema>;

export const DriverPodFieldsSchema = z.object({
  idempotency_key: IdempotencyKeySchema,
  stop_id: z.string().trim().min(1).max(128).optional().nullable(),
  recipient_name: z.string().trim().max(160).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  signature_data_url: z
    .string()
    .max(260_000, 'Signature payload is too large')
    .refine(
      (val) => val === '' || /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(val),
      'Signature must be a PNG data URL',
    )
    .optional()
    .nullable(),
  client_recorded_at: OptionalIsoDateSchema,
});

export type DriverPodFieldsDto = z.infer<typeof DriverPodFieldsSchema>;
