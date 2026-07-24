import { z } from 'zod';

export const InstallPluginSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).min(0),
});

// Optional here — Plan 37-04's service layer enforces it's required only when
// the target version's declared action set actually changed from the
// current install's.
export const UpgradePluginInstallSchema = z.object({
  version: z.string().trim().min(1),
  confirmed_action_kinds: z.array(z.string()).optional(),
});

export type InstallPluginDto = z.infer<typeof InstallPluginSchema>;
export type UpgradePluginInstallDto = z.infer<typeof UpgradePluginInstallSchema>;

// Deliberately does NOT include a tenant_id/company_id field; the tenant
// scope for every plugins mutation always comes from requireCompanyId(ctx)
// in plugins.service.ts (Plan 37-04), never from the request body.
