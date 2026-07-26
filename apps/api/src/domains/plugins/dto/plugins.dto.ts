import { z } from 'zod';
import { ACTION_KINDS } from '../../actions/actions.types';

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

// `manifest` is mostly loose/passthrough here — the backend never
// re-implements or loosens the FULL structural surface of
// `validateManifest()` (apps/workspaces' own client-side check). Beyond the
// pinned identity fields (fixed version, known group enum), this schema only
// asserts the minimum shape (WR-05) `validateManifest()` itself treats as
// required — non-empty `settingsSchema`/`uiSchema` arrays and a well-formed
// `logic.kind`/`logic.source` — so a structurally-broken manifest sent by a
// caller that bypasses the workspaces app's own validation entirely (any
// direct `POST /author` caller with `program.build`) is rejected with a 400
// here rather than only failing later, for a different teammate, at
// render/transform time. Everything else (description, icon, ...) still
// flows through untyped as opaque JSONB. `pluginId` — not `manifest.id` —
// is the authoritative identifier: Plan 38-02's service must overwrite
// `manifest.id`/`manifest.version` from `pluginId`/`'1.0.0'` before
// persisting, so a stale/mismatched `manifest.id` sent by the client can
// never diverge from the `plugin_versions.plugin_id` column that
// registry.ts's hydrate() keys off of.
const DurableActionSchema = z
  .object({
    // WR-03: re-validated server-side against the same closed vocabulary
    // POST /actions/invoke enforces (ACTION_KINDS, actions.types.ts) — the
    // client's validateManifest() only enforces its own narrower
    // IMPLEMENTED_DURABLE_ACTION_KINDS subset, but that check is bypassable
    // by any direct API caller. Rejecting an unknown kind here at author
    // time avoids ever persisting a declared_action_kinds/grant row that
    // can never actually be invoked.
    kind: z.enum(ACTION_KINDS),
    configFrom: z.record(z.string(), z.string()).optional(),
  })
  .passthrough();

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
      settingsSchema: z.array(z.unknown()),
      uiSchema: z.array(z.unknown()).min(1, 'uiSchema must declare at least one node'),
      logic: z
        .object({
          kind: z.enum(['transform', 'action']),
          source: z.string().min(1, 'logic.source is required'),
        })
        .passthrough(),
      durableAction: DurableActionSchema.optional(),
    })
    .passthrough(),
});

export type AuthorPluginDto = z.infer<typeof AuthorPluginSchema>;
