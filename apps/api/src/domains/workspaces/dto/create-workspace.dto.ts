import { z } from 'zod';
import { WORKSPACE_KINDS } from '../workspaces.types';

// Slug and name are generated server-side; the client only chooses the kind.
export const CreateWorkspaceSchema = z.object({
  kind: z.enum(WORKSPACE_KINDS),
});

export type CreateWorkspaceDto = z.infer<typeof CreateWorkspaceSchema>;
