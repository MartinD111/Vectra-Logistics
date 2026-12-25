import { z } from 'zod';

const MemberRoleSchema = z.enum([
  'carrier', 'shipper', 'admin', 'dispatcher', 'logist', 'finance', 'driver', 'viewer',
]);

export const CreateInvitationSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  role: MemberRoleSchema,
  role_label: z.enum(['Admin', 'Dispatcher', 'Forwarder', 'Fleet Manager', 'Finance', 'Driver', 'Viewer']).nullable().optional(),
});

export const AcceptInvitationSchema = z.object({
  first_name: z.string().trim().min(1).max(80),
  last_name: z.string().trim().min(1).max(80),
  password: z.string().min(8).max(256),
  phone: z.string().trim().max(50).nullable().optional(),
});

export type CreateInvitationDto = z.infer<typeof CreateInvitationSchema>;
export type AcceptInvitationDto = z.infer<typeof AcceptInvitationSchema>;
