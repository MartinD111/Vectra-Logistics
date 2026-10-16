import { z } from 'zod';

const LegacyRoleSchema = z.enum(['carrier', 'shipper', 'admin']);

export const CreateInvitationSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  role: LegacyRoleSchema,
  role_label: z.enum(['Admin', 'Dispatcher', 'Forwarder', 'Fleet Manager', 'Viewer']).nullable().optional(),
});

export const AcceptInvitationSchema = z.object({
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  password: z.string().min(8).max(256),
  phone: z.string().trim().max(50).nullable().optional(),
});

export type CreateInvitationDto = z.infer<typeof CreateInvitationSchema>;
export type AcceptInvitationDto = z.infer<typeof AcceptInvitationSchema>;
