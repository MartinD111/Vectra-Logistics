import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { AppError } from '../../core/errors/AppError';
import { withTransaction } from '../../core/db/transaction';
import { recordEvent } from '../../core/events/activityLog';
import { mailer } from '../../core/email/mailer';
import { outlookService } from '../outlook/outlook.service';
import { teamRepository } from './team.repository';
import { PublicInvitation, TeamInvitation, TeamMember, TeamMemberActivity, MemberStats, ProjectAssignment, ProjectMember } from './team.types';
import { AddMemberSchema, UpdateRoleSchema, UpdateCustomRoleTitleSchema } from './dto/member.dto';
import { AssignProjectSchema, UpdateAssignmentSchema } from './dto/assignment.dto';
import { AcceptInvitationSchema, CreateInvitationSchema } from './dto/invitation.dto';

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const WORKSPACES_PUBLIC_URL = process.env.WORKSPACES_PUBLIC_URL || 'http://localhost:3001';

class TeamService {
  listMembers(companyId: string): Promise<TeamMemberActivity[]> {
    return teamRepository.listMembersWithActivity(companyId);
  }

  async getMemberStats(id: string, companyId: string): Promise<MemberStats> {
    const member = await teamRepository.findMember(id, companyId);
    if (!member) throw new AppError(404, 'Member not found');
    return teamRepository.memberStats(companyId, id);
  }

  async addMember(
    companyId: string, requestingRole: string, actorId: string | null, body: unknown,
  ): Promise<TeamMember> {
    this.assertAdmin(requestingRole);
    const parsed = AddMemberSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    if (await teamRepository.emailExists(parsed.data.email)) {
      throw new AppError(409, 'A user with that email already exists');
    }

    const password_hash = await bcrypt.hash(parsed.data.password, 10);
    const member = await teamRepository.createMember(companyId, {
      email: parsed.data.email,
      password_hash,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      role: parsed.data.role,
      custom_role_title: parsed.data.custom_role_title ?? null,
      phone: parsed.data.phone ?? null,
    });

    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.member.added',
      objectType: 'user', objectId: member.id,
      payload: { email: member.email, role: member.role },
    });
    return member;
  }

  async updateRole(
    id: string, companyId: string, requestingRole: string, actorId: string | null, body: unknown,
  ): Promise<TeamMember> {
    this.assertAdmin(requestingRole);
    const parsed = UpdateRoleSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const member = await teamRepository.findMember(id, companyId);
    if (!member) throw new AppError(404, 'Member not found');

    const updated = await teamRepository.updateRole(id, companyId, parsed.data.role);
    if (!updated) throw new AppError(404, 'Member not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.member.role_changed',
      objectType: 'user', objectId: id,
      payload: { role: parsed.data.role },
    });
    return updated;
  }

  async removeMember(id: string, companyId: string, requestingRole: string, actorId: string | null): Promise<void> {
    this.assertAdmin(requestingRole);
    if (id === actorId) throw new AppError(400, 'You cannot remove yourself');
    const member = await teamRepository.findMember(id, companyId);
    if (!member) throw new AppError(404, 'Member not found');
    await teamRepository.deleteMember(id, companyId);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.member.removed',
      objectType: 'user', objectId: id, payload: { email: member.email },
    });
  }

  async updateCustomRoleTitle(
    id: string, companyId: string, requestingRole: string, actorId: string | null, body: unknown,
  ): Promise<TeamMember> {
    this.assertAdmin(requestingRole);
    const parsed = UpdateCustomRoleTitleSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const member = await teamRepository.findMember(id, companyId);
    if (!member) throw new AppError(404, 'Member not found');

    const updated = await teamRepository.updateCustomRoleTitle(id, companyId, parsed.data.custom_role_title);
    if (!updated) throw new AppError(404, 'Member not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.member.custom_role_updated',
      objectType: 'user', objectId: id,
      payload: { custom_role_title: parsed.data.custom_role_title },
    });
    return updated;
  }

  async listInvitations(companyId: string, requestingRole: string): Promise<TeamInvitation[]> {
    this.assertAdmin(requestingRole);
    return teamRepository.listInvitations(companyId);
  }

  async createInvitation(
    companyId: string, requestingRole: string, actorId: string | null, body: unknown,
  ): Promise<TeamInvitation> {
    this.assertAdmin(requestingRole);
    const parsed = CreateInvitationSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    if (await teamRepository.emailExists(parsed.data.email)) {
      throw new AppError(409, 'A user with that email already exists');
    }
    if (await teamRepository.findPendingInvitationByEmail(companyId, parsed.data.email)) {
      throw new AppError(409, 'An active invitation already exists for that email');
    }
    const token = this.newToken();
    const invitation = await teamRepository.createInvitation({
      companyId, email: parsed.data.email, role: parsed.data.role, roleLabel: parsed.data.role_label ?? null,
      tokenHash: this.hashToken(token), expiresAt: this.expiry(), actorId,
    });
    const delivered = await this.deliverInvitation(companyId, invitation, token);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.invitation.created', objectType: 'workspace_invitation',
      objectId: invitation.id, payload: { email: invitation.email, role: invitation.role, delivered },
    });
    return (await teamRepository.findInvitationById(invitation.id, companyId))!;
  }

  async resendInvitation(
    id: string, companyId: string, requestingRole: string, actorId: string | null,
  ): Promise<TeamInvitation> {
    this.assertAdmin(requestingRole);
    const current = await teamRepository.findInvitationById(id, companyId);
    if (!current) throw new AppError(404, 'Invitation not found');
    if (current.status !== 'pending') throw new AppError(409, 'Only pending invitations can be resent');
    const token = this.newToken();
    const invitation = await teamRepository.replaceInvitationToken(id, companyId, this.hashToken(token), this.expiry());
    if (!invitation) throw new AppError(409, 'Invitation is no longer pending');
    const delivered = await this.deliverInvitation(companyId, invitation, token);
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.invitation.resent', objectType: 'workspace_invitation',
      objectId: id, payload: { delivered },
    });
    return (await teamRepository.findInvitationById(id, companyId))!;
  }

  async revokeInvitation(
    id: string, companyId: string, requestingRole: string, actorId: string | null,
  ): Promise<TeamInvitation> {
    this.assertAdmin(requestingRole);
    const invitation = await teamRepository.revokeInvitation(id, companyId);
    if (!invitation) throw new AppError(404, 'Pending invitation not found');
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.invitation.revoked', objectType: 'workspace_invitation', objectId: id,
    });
    return invitation;
  }

  async inspectInvitation(token: string): Promise<PublicInvitation> {
    const result = await withTransaction(async (client) => {
      const invitation = await teamRepository.findInvitationForUpdate(client, this.hashToken(token));
      if (!invitation) throw new AppError(404, 'Invitation not found');
      if (invitation.status === 'pending' && invitation.expires_at.getTime() <= Date.now()) {
        await teamRepository.expireInvitationTx(client, invitation.id);
        invitation.status = 'expired';
      }
      return invitation;
    });
    return this.toPublicInvitation(result);
  }

  async acceptInvitation(token: string, body: unknown): Promise<TeamMember> {
    const parsed = AcceptInvitationSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const result = await withTransaction(async (client) => {
      const invitation = await teamRepository.findInvitationForUpdate(client, this.hashToken(token));
      if (!invitation) throw new AppError(404, 'Invitation not found');
      if (invitation.status !== 'pending') throw new AppError(409, 'Invitation is no longer active');
      if (invitation.expires_at.getTime() <= Date.now()) {
        await teamRepository.expireInvitationTx(client, invitation.id);
        throw new AppError(410, 'Invitation has expired');
      }
      if (await teamRepository.emailExistsTx(client, invitation.email)) {
        throw new AppError(409, 'A user with that email already exists');
      }
      const created = await teamRepository.createMemberTx(client, invitation.company_id, {
        email: invitation.email, password_hash: passwordHash, first_name: parsed.data.first_name,
        last_name: parsed.data.last_name, role: invitation.role, custom_role_title: invitation.role_label,
        phone: parsed.data.phone ?? null,
      });
      await teamRepository.acceptInvitationTx(client, invitation.id, created.id);
      return { member: created, companyId: invitation.company_id };
    });
    await recordEvent({
      tenantId: result.companyId, actorId: result.member.id,
      verb: 'team.invitation.accepted', objectType: 'user', objectId: result.member.id,
    });
    return result.member;
  }

  // ── Project assignments ────────────────────────────────────────────────────

  async listAssignments(id: string, companyId: string): Promise<ProjectAssignment[]> {
    const member = await teamRepository.findMember(id, companyId);
    if (!member) throw new AppError(404, 'Member not found');
    return teamRepository.listAssignments(id, companyId);
  }

  async assignProject(
    id: string, companyId: string, requestingRole: string, actorId: string | null, body: unknown,
  ): Promise<ProjectAssignment> {
    this.assertAdmin(requestingRole);
    const parsed = AssignProjectSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const member = await teamRepository.findMember(id, companyId);
    if (!member) throw new AppError(404, 'Member not found');
    await this.assertOwnedProject(parsed.data.project_id, companyId);

    const assignment = await teamRepository.upsertAssignment(
      companyId, parsed.data.project_id, id, parsed.data.planned_pct,
    );
    await recordEvent({
      tenantId: companyId, actorId, verb: 'team.member.assigned_project',
      objectType: 'project_assignment', objectId: assignment.id, projectId: parsed.data.project_id,
      payload: { user_id: id, planned_pct: parsed.data.planned_pct },
    });
    return assignment;
  }

  async updateAssignment(
    id: string, assignmentId: string, companyId: string, requestingRole: string, actorId: string | null, body: unknown,
  ): Promise<ProjectAssignment> {
    this.assertAdmin(requestingRole);
    const parsed = UpdateAssignmentSchema.safeParse(body);
    if (!parsed.success) throw new AppError(400, parsed.error.issues[0].message);

    const assignment = await teamRepository.findAssignment(assignmentId, companyId);
    if (!assignment || assignment.user_id !== id) throw new AppError(404, 'Assignment not found');

    const updated = await teamRepository.updateAssignmentPct(assignmentId, companyId, parsed.data.planned_pct);
    if (!updated) throw new AppError(404, 'Assignment not found');
    return updated;
  }

  async removeAssignment(
    id: string, assignmentId: string, companyId: string, requestingRole: string,
  ): Promise<void> {
    this.assertAdmin(requestingRole);
    const assignment = await teamRepository.findAssignment(assignmentId, companyId);
    if (!assignment || assignment.user_id !== id) throw new AppError(404, 'Assignment not found');
    await teamRepository.deleteAssignment(assignmentId, companyId);
  }

  async listProjectMembers(projectId: string, companyId: string): Promise<ProjectMember[]> {
    await this.assertOwnedProject(projectId, companyId);
    return teamRepository.listProjectMembers(projectId, companyId);
  }

  private async assertOwnedProject(projectId: string, companyId: string): Promise<void> {
    const projectCompanyId = await teamRepository.findProjectCompany(projectId);
    if (!projectCompanyId) throw new AppError(404, 'Project not found');
    if (projectCompanyId !== companyId) throw new AppError(403, 'Forbidden');
  }

  private assertAdmin(role: string): void {
    if (role !== 'admin') throw new AppError(403, 'Only an admin can manage the team');
  }

  private newToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private expiry(): Date {
    return new Date(Date.now() + INVITATION_LIFETIME_MS);
  }

  private async deliverInvitation(companyId: string, invitation: TeamInvitation, token: string): Promise<boolean> {
    const mailbox = await outlookService.getFreshAccessToken(companyId).catch(() => null);
    if (mailbox) {
      const baseUrl = (process.env.WORKSPACES_PUBLIC_URL || WORKSPACES_PUBLIC_URL).replace(/\/+$/, '');
      const url = `${baseUrl}/invite/${encodeURIComponent(token)}`;
      try {
        const response = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
          method: 'POST',
          headers: { Authorization: `Bearer ${mailbox.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: {
            subject: 'You are invited to Vectra Workspaces',
            body: { contentType: 'HTML', content: `<p>You have been invited to Vectra Workspaces.</p><p><a href="${url}">Accept invitation</a></p>` },
            toRecipients: [{ emailAddress: { address: invitation.email } }],
          } }),
          signal: AbortSignal.timeout(10_000),
        });
        if (response.ok) {
          await teamRepository.setInvitationDelivery(invitation.id, companyId, true);
          return true;
        }
        await response.body?.cancel?.().catch(() => undefined);
      } catch {
        // Fall back to the platform transactional mailer below.
      }
    }

    const fallback = await mailer.sendTeamInvitationEmail(invitation.email, token).catch(() => ({
      delivered: false,
      provider: 'none' as const,
      reason: 'unexpected_error',
    }));
    const sent = Boolean(fallback.delivered);
    await teamRepository.setInvitationDelivery(invitation.id, companyId, sent);
    return sent;
  }

  private toPublicInvitation(invitation: TeamInvitation): PublicInvitation {
    const [local, domain] = invitation.email.split('@');
    return {
      status: invitation.status, role_label: invitation.role_label, expires_at: invitation.expires_at,
      email_hint: `${local.slice(0, 1)}${'*'.repeat(Math.max(2, local.length - 1))}@${domain}`,
    };
  }

}

export const teamService = new TeamService();
