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

// `manifest` is deliberately loose/passthrough here — the backend never
// re-implements or loosens `validateManifest()` (apps/workspaces' own
// structural check that already ran client-side before this request was
// sent). Only the fields the backend itself needs to trust are pinned
// (fixed version, known group enum); everything else (settingsSchema,
// uiSchema, logic, durableAction, description, icon, ...) flows through
// untyped as opaque JSONB. `pluginId` — not `manifest.id` — is the
// authoritative identifier: Plan 38-02's service must overwrite
// `manifest.id`/`manifest.version` from `pluginId`/`'1.0.0'` before
// persisting, so a stale/mismatched `manifest.id` sent by the client can
// never diverge from the `plugin_versions.plugin_id` column that
// registry.ts's hydrate() keys off of.
export const AuthorPluginSchema = z.object({
  pluginId: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[a-zA-Z0-9._-]+$/, 'pluginId may only contain letters, numbers, dots, dashes and underscores'),
  manifest: z
    .object({
      id: z.string().trim().min(1),
      title: z.string().trim().min(1),
      version: z.literal('1.0.0'),
      group: z.enum(['input', 'process', 'output', 'layout']),
    })
    .passthrough(),
});

export type AuthorPluginDto = z.infer<typeof AuthorPluginSchema>;
