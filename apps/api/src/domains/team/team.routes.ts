import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import {
  listMembers, getMemberStats, addMember, updateRole, removeMember, updateCustomRoleTitle,
  listAssignments, assignProject, updateAssignment, removeAssignment, listProjectMembers,
  listInvitations, createInvitation, resendInvitation, revokeInvitation, inspectInvitation, acceptInvitation,
} from './team.controller';

const router = Router();
// Invitation acceptance is intentionally public, but keyed by a high-entropy opaque token.
router.get('/invitations/:token', inspectInvitation);
router.post('/invitations/:token/accept', acceptInvitation);
router.use(authenticateToken);

// Registered before /:id so "by-project" isn't matched as a member id.
router.get('/by-project/:projectId', listProjectMembers);

router.get('/', listMembers);
router.post('/', addMember);
router.get('/invitations', listInvitations);
router.post('/invitations', createInvitation);
router.post('/invitations/:id/resend', resendInvitation);
router.post('/invitations/:id/revoke', revokeInvitation);
router.get('/:id/stats', getMemberStats);
router.patch('/:id/role', updateRole);
router.patch('/:id/custom-role', updateCustomRoleTitle);
router.get('/:id/assignments', listAssignments);
router.post('/:id/assignments', assignProject);
router.patch('/:id/assignments/:assignmentId', updateAssignment);
router.delete('/:id/assignments/:assignmentId', removeAssignment);
router.delete('/:id', removeMember);

export default router;
