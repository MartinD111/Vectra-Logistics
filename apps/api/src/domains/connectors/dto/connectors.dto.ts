import { z } from 'zod';

// POST /connectors/connections body. Deliberately has no tenant_id field —
// tenant is always derived server-side from requireCompanyId(ctx) in the
// service, never accepted from the request body (same rule actions.dto.ts's
// CreateGrantSchema comment documents — see this plan's threat_model T-40-04).
export const CreateConnectionSchema = z.object({
  connector_id: z.string().trim().min(1).max(100),
});

// POST /connectors/connections/:id/toggle body (CONN-02/D-09).
export const ToggleConnectionSchema = z.object({
  enabled: z.boolean(),
});

export type CreateConnectionDto = z.infer<typeof CreateConnectionSchema>;
export type ToggleConnectionDto = z.infer<typeof ToggleConnectionSchema>;
