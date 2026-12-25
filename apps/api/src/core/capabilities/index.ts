import { Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError';
import {
  type RequestContext,
  type RequestWithContext,
  requireRequestContext,
} from '../auth/request-context';

export type CapabilityName =
  | 'workspace.admin'
  | 'page.edit'
  | 'record.read'
  | 'record.write'
  | 'program.build'
  | 'program.run'
  | 'workflow.build'
  | 'workflow.run'
  | 'integration.admin'
  | 'module.access'
  | 'action.invoke'
  | 'finance.manage'
  | 'crm.credit_limit.edit'
  | 'dispatch.manage'
  | 'tendering.approve';

export interface CapabilityResult {
  allowed: boolean;
  reason: 'authenticated' | 'admin' | 'role' | 'missing-company' | 'missing-user';
  capability: CapabilityName;
  metadata?: Record<string, unknown>;
}

export interface CapabilityMode {
  allowed: boolean;
  reason: 'available' | 'unavailable';
  explicitFallback:
    | null
    | {
      kind: 'demo';
      label: string;
    };
}

function hasAuthenticatedCompany(ctx: RequestContext): boolean {
  return !!ctx.user && !!ctx.companyId;
}

function isWorkspaceAdmin(ctx: RequestContext): boolean {
  return ctx.roles.includes('admin');
}

function hasAnyRole(ctx: RequestContext, allowed: readonly string[]): boolean {
  return ctx.roles.some((role) => allowed.includes(role));
}

const READ_ONLY_ROLES = new Set(['viewer', 'driver']);

function canWriteOperationalData(ctx: RequestContext): boolean {
  return hasAuthenticatedCompany(ctx) && !ctx.roles.every((role) => READ_ONLY_ROLES.has(role));
}

class CapabilityService {
  can(ctx: RequestContext, capability: CapabilityName, metadata: Record<string, unknown> = {}): CapabilityResult {
    if (!ctx.user) {
      return { allowed: false, reason: 'missing-user', capability, metadata };
    }
    if (!ctx.companyId) {
      return { allowed: false, reason: 'missing-company', capability, metadata };
    }

    switch (capability) {
      case 'workspace.admin':
      case 'integration.admin':
        return {
          allowed: isWorkspaceAdmin(ctx),
          reason: 'admin',
          capability,
          metadata,
        };
      case 'finance.manage':
      case 'crm.credit_limit.edit':
        return {
          allowed: hasAnyRole(ctx, ['admin', 'finance']),
          reason: 'role',
          capability,
          metadata,
        };
      case 'dispatch.manage':
        return {
          allowed: hasAnyRole(ctx, ['admin', 'dispatcher', 'carrier', 'shipper']),
          reason: 'role',
          capability,
          metadata,
        };
      case 'tendering.approve':
        return {
          allowed: hasAnyRole(ctx, ['admin', 'dispatcher', 'finance']),
          reason: 'role',
          capability,
          metadata,
        };
      case 'record.read':
      case 'module.access':
        return {
          allowed: hasAuthenticatedCompany(ctx),
          reason: 'authenticated',
          capability,
          metadata,
        };
      case 'page.edit':
      case 'record.write':
      case 'program.build':
      case 'program.run':
      case 'workflow.build':
      case 'workflow.run':
      case 'action.invoke':
        return {
          allowed: canWriteOperationalData(ctx),
          reason: canWriteOperationalData(ctx) ? 'authenticated' : 'role',
          capability,
          metadata,
        };
      default:
        return {
          allowed: false,
          reason: 'missing-user',
          capability,
          metadata,
        };
    }
  }

  canWorkspaceAdmin(ctx: RequestContext): CapabilityResult {
    return this.can(ctx, 'workspace.admin');
  }

  canEditPage(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'page.edit', metadata);
  }

  canReadRecord(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'record.read', metadata);
  }

  canWriteRecord(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'record.write', metadata);
  }

  canBuildProgram(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'program.build', metadata);
  }

  canRunWorkflow(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'workflow.run', metadata);
  }

  canBuildWorkflow(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'workflow.build', metadata);
  }

  canAdminIntegration(ctx: RequestContext, metadata: Record<string, unknown> = {}): CapabilityResult {
    return this.can(ctx, 'integration.admin', metadata);
  }

  canAccessModule(ctx: RequestContext, moduleKey: string): CapabilityResult {
    return this.can(ctx, 'module.access', { moduleKey });
  }

  resolveCapabilityMode(
    ctx: RequestContext,
    capabilityKey: string,
    options: { available: boolean; explicitFallbackLabel?: string | null },
  ): CapabilityMode {
    if (options.available) {
      return { allowed: true, reason: 'available', explicitFallback: null };
    }

    if (ctx.deploymentCapabilities.allowsExplicitFallbacks && options.explicitFallbackLabel) {
      return {
        allowed: true,
        reason: 'available',
        explicitFallback: { kind: 'demo', label: options.explicitFallbackLabel },
      };
    }

    return { allowed: false, reason: 'unavailable', explicitFallback: null };
  }
}

export const capabilityService = new CapabilityService();

export function assertCapability(
  ctx: RequestContext,
  capability: CapabilityName,
  metadata: Record<string, unknown> = {},
): void {
  const result = capabilityService.can(ctx, capability, metadata);
  if (!result.allowed) {
    throw new AppError(403, `Forbidden: missing capability ${capability}`);
  }
}

export function requireCapability(
  capability: CapabilityName,
  metadata: Record<string, unknown> = {},
) {
  return (req: RequestWithContext, _res: Response, next: NextFunction) => {
    try {
      const ctx = requireRequestContext(req);
      assertCapability(ctx, capability, metadata);
      next();
    } catch (error) {
      next(error);
    }
  };
}
