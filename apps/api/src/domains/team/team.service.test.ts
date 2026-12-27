import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../../core/db';
import { mailer } from '../../core/email/mailer';
import { outlookService } from '../outlook/outlook.service';
import { teamRepository } from './team.repository';
import { teamService } from './team.service';
import type { TeamInvitation } from './team.types';

const companyId = '10000000-0000-4000-8000-000000000001';
const actorId = '20000000-0000-4000-8000-000000000001';

function makeInvitation(overrides: Partial<TeamInvitation> = {}): TeamInvitation {
  const now = new Date();
  return {
    id: '30000000-0000-4000-8000-000000000001',
    company_id: companyId,
    email: 'invitee@example.test',
    role: 'carrier',
    role_label: 'Dispatcher',
    status: 'pending',
    delivery_status: 'pending',
    delivery_error: null,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    invited_by: actorId,
    accepted_by: null,
    accepted_at: null,
    revoked_at: null,
    last_resent_at: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

afterEach(() => mock.restoreAll());

describe('teamService invitation delivery', () => {
  it('delivers via connected Outlook mailbox first without falling back to transactional mailer', async () => {
    const created = makeInvitation();
    const deliveryUpdates: boolean[] = [];

    mock.method(db, 'query', async () => ({ rows: [] }));
    mock.method(teamRepository, 'emailExists', async () => false);
    mock.method(teamRepository, 'findPendingInvitationByEmail', async () => null);
    mock.method(teamRepository, 'createInvitation', async () => created);
    mock.method(teamRepository, 'setInvitationDelivery', async (_id: string, _co: string, sent: boolean) => {
      deliveryUpdates.push(sent);
      return { ...created, delivery_status: sent ? 'sent' : 'failed' };
    });
    mock.method(teamRepository, 'findInvitationById', async () => ({
      ...created,
      delivery_status: deliveryUpdates.at(-1) ? 'sent' : 'failed',
    }));
    mock.method(outlookService, 'getFreshAccessToken', async () => ({
      accessToken: 'outlook-access-token',
      email: 'ops@company.test',
    }));

    const fetchCalls: string[] = [];
    mock.method(globalThis, 'fetch', async (input: unknown) => {
      fetchCalls.push(String(input));
      return new Response(null, { status: 202 });
    });

    const fallbackSpy = mock.method(mailer, 'sendTeamInvitationEmail', async () => ({
      delivered: true,
      provider: 'resend' as const,
      status: 200,
    }));

    const result = await teamService.createInvitation(companyId, 'admin', actorId, {
      email: 'invitee@example.test',
      role: 'carrier',
      role_label: 'Dispatcher',
    });

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0], 'https://graph.microsoft.com/v1.0/me/sendMail');
    assert.equal(fallbackSpy.mock.callCount(), 0);
    assert.deepEqual(deliveryUpdates, [true]);
    assert.equal(result.delivery_status, 'sent');
  });

  it('falls back to transactional mailer when Outlook is disconnected and persists delivery result', async () => {
    const created = makeInvitation();
    const deliveryUpdates: boolean[] = [];

    mock.method(db, 'query', async () => ({ rows: [] }));
    mock.method(teamRepository, 'emailExists', async () => false);
    mock.method(teamRepository, 'findPendingInvitationByEmail', async () => null);
    mock.method(teamRepository, 'createInvitation', async () => created);
    mock.method(teamRepository, 'setInvitationDelivery', async (_id: string, _co: string, sent: boolean) => {
      deliveryUpdates.push(sent);
      return { ...created, delivery_status: sent ? 'sent' : 'failed' };
    });
    mock.method(teamRepository, 'findInvitationById', async () => ({
      ...created,
      delivery_status: deliveryUpdates.at(-1) ? 'sent' : 'failed',
    }));
    mock.method(outlookService, 'getFreshAccessToken', async () => null);

    const fallbackCalls: Array<{ email: string; token: string }> = [];
    mock.method(mailer, 'sendTeamInvitationEmail', async (email: string, token: string) => {
      fallbackCalls.push({ email, token });
      return { delivered: true, provider: 'resend' as const, status: 200 };
    });

    const result = await teamService.createInvitation(companyId, 'admin', actorId, {
      email: 'invitee@example.test',
      role: 'carrier',
    });

    assert.equal(fallbackCalls.length, 1);
    assert.equal(fallbackCalls[0].email, 'invitee@example.test');
    assert.ok(fallbackCalls[0].token.length > 0);
    assert.deepEqual(deliveryUpdates, [true]);
    assert.equal(result.delivery_status, 'sent');
  });

  it('falls back when Outlook returns non-OK or throws, and marks failed when transactional mailer fails', async () => {
    const created = makeInvitation();
    const deliveryUpdates: boolean[] = [];

    mock.method(db, 'query', async () => ({ rows: [] }));
    mock.method(teamRepository, 'emailExists', async () => false);
    mock.method(teamRepository, 'findPendingInvitationByEmail', async () => null);
    mock.method(teamRepository, 'createInvitation', async () => created);
    mock.method(teamRepository, 'setInvitationDelivery', async (_id: string, _co: string, sent: boolean) => {
      deliveryUpdates.push(sent);
      return { ...created, delivery_status: sent ? 'sent' : 'failed' };
    });
    mock.method(teamRepository, 'findInvitationById', async () => ({
      ...created,
      delivery_status: deliveryUpdates.at(-1) ? 'sent' : 'failed',
    }));
    mock.method(outlookService, 'getFreshAccessToken', async () => ({
      accessToken: 'expired-or-rejected-token',
      email: 'ops@company.test',
    }));

    // Case 1: Outlook returns HTTP 401 -> fallback succeeds -> sent=true
    mock.method(globalThis, 'fetch', async () => new Response('unauthorized', { status: 401 }));
    mock.method(mailer, 'sendTeamInvitationEmail', async () => ({
      delivered: true,
      provider: 'postmark' as const,
      status: 200,
    }));

    const afterFallbackOk = await teamService.createInvitation(companyId, 'admin', actorId, {
      email: 'invitee@example.test',
      role: 'shipper',
    });
    assert.equal(afterFallbackOk.delivery_status, 'sent');

    // Case 2: Outlook fetch throws -> fallback returns unconfigured/failed -> sent=false
    mock.method(globalThis, 'fetch', async () => {
      throw new Error('network error');
    });
    mock.method(mailer, 'sendTeamInvitationEmail', async () => ({
      delivered: false,
      provider: 'none' as const,
      reason: 'unconfigured',
    }));

    const afterBothFail = await teamService.createInvitation(companyId, 'admin', actorId, {
      email: 'invitee@example.test',
      role: 'shipper',
    });
    assert.equal(afterBothFail.delivery_status, 'failed');
    assert.deepEqual(deliveryUpdates, [true, false]);
  });

  it('resendInvitation uses fallback transactional mailer when Outlook is unavailable', async () => {
    const existing = makeInvitation({ delivery_status: 'failed' });
    const deliveryUpdates: boolean[] = [];

    mock.method(db, 'query', async () => ({ rows: [] }));
    mock.method(teamRepository, 'findInvitationById', async () => ({
      ...existing,
      delivery_status: deliveryUpdates.at(-1) ? 'sent' : 'failed',
    }));
    mock.method(teamRepository, 'replaceInvitationToken', async () => existing);
    mock.method(teamRepository, 'setInvitationDelivery', async (_id: string, _co: string, sent: boolean) => {
      deliveryUpdates.push(sent);
      return { ...existing, delivery_status: sent ? 'sent' : 'failed' };
    });
    mock.method(outlookService, 'getFreshAccessToken', async () => null);
    mock.method(mailer, 'sendTeamInvitationEmail', async () => ({
      delivered: true,
      provider: 'webhook' as const,
      status: 200,
    }));

    const resent = await teamService.resendInvitation(existing.id, companyId, 'admin', actorId);
    assert.deepEqual(deliveryUpdates, [true]);
    assert.equal(resent.delivery_status, 'sent');
  });
});
