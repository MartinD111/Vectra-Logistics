import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { db } from '../../core/db';
import { outlookService } from '../outlook/outlook.service';
import { teamService } from './team.service';

const companyId = randomUUID();
const adminId = randomUUID();
const token = 'invite-token-used-only-in-test';

describe('team invitations', () => {
  before(async () => {
    assert.equal(new URL(process.env.DATABASE_URL!).pathname, '/vectra_test', 'Requires isolated vectra_test database');
    await db.query(`INSERT INTO companies (id, name) VALUES ($1, 'Invitation Test')`, [companyId]);
    await db.query(
      `INSERT INTO users (id, company_id, email, password_hash, first_name, last_name, role, is_verified)
       VALUES ($1, $2, $3, 'x', 'Test', 'Admin', 'admin', TRUE)`,
      [adminId, companyId, `admin-${adminId}@example.test`],
    );
  });

  after(async () => {
    await db.query('DELETE FROM activity_events WHERE tenant_id = $1', [companyId]).catch(() => undefined);
    await db.query('DELETE FROM workspace_invitations WHERE company_id = $1', [companyId]);
    await db.query('DELETE FROM users WHERE company_id = $1', [companyId]);
    await db.query('DELETE FROM companies WHERE id = $1', [companyId]);
    mock.restoreAll();
  });

  it('stores only a token hash, reports failed delivery, and creates a member on acceptance', async () => {
    mock.method(outlookService, 'getFreshAccessToken', async () => null);
    const tokenMethod = (teamService as unknown as { newToken: () => string }).newToken;
    (teamService as unknown as { newToken: () => string }).newToken = () => token;
    try {
      const invitation = await teamService.createInvitation(companyId, 'admin', adminId, {
        email: `invite-${companyId}@example.test`, role: 'carrier', role_label: 'Dispatcher',
      });
      assert.equal(invitation.delivery_status, 'failed');
      const { rows } = await db.query<{ token_hash: string }>(
        'SELECT token_hash FROM workspace_invitations WHERE id = $1', [invitation.id],
      );
      assert.notEqual(rows[0].token_hash, token);
      assert.equal((await teamService.inspectInvitation(token)).status, 'pending');
      const member = await teamService.acceptInvitation(token, {
        first_name: 'Invited', last_name: 'Member', password: 'correct-horse-battery-staple',
      });
      assert.equal(member.email, `invite-${companyId}@example.test`);
      assert.equal((await teamService.inspectInvitation(token)).status, 'accepted');
    } finally {
      (teamService as unknown as { newToken: () => string }).newToken = tokenMethod;
      mock.restoreAll();
    }
  });
});
