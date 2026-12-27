import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { db } from '../config/db';
import { withTransaction } from '../core/db/transaction';
import { randomUUID as uuidv4 } from 'node:crypto';
import { AuthRequest } from '../middleware/authMiddleware';
import { recordEvent } from '../core/events/activityLog';
import { getJwtSecret, getDeploymentMode } from '../core/config/secrets';
import { KIND_SEED_MODULES } from '../domains/workspaces/workspaces.types';
import { mailer } from '../core/email/mailer';
import { z } from 'zod';
import type { PoolClient } from 'pg';

const JWT_EXPIRES_IN = '24h';

const SignupSchema = z.object({
  email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters long')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes long'),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  role: z.enum(['carrier', 'shipper']),
  phone: z.string().trim().max(50).optional(),
  company_name: z.string().trim().min(1, 'Company name is required').max(255),
  company_address: z.string().trim().max(1000).optional(),
  company_vat: z.string().trim().max(50).optional(),
  company_city: z.string().trim().max(100).optional(),
  company_country: z.string().trim().max(100).optional(),
  company_postal_code: z.string().trim().max(20).optional(),
});

// Signup
export const signup = async (req: Request, res: Response) => {
  // On-prem installs are single-company by design: public self-service
  // registration is unconditionally closed (D-04), checked before any DB I/O.
  if (getDeploymentMode() === 'on-prem') {
    return res.status(403).json({ error: 'Registration is closed on this on-premise install' });
  }

  const parsed = SignupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  let client: PoolClient | undefined;
  let inTransaction = false;
  try {
    client = await db.connect();
    const { 
      email, password, first_name, last_name, role, phone,
      company_name, company_address, company_vat, company_city, company_country, company_postal_code
    } = parsed.data;

    // Check if user already exists
    const existingUser = await client.query('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    await client.query('BEGIN');
    inTransaction = true;

    let companyId = null;

    // Handle company creation for carriers and shippers
    if (role === 'carrier' || role === 'shipper') {
      if (!company_name) {
        throw new Error('Company name is required for carriers and shippers');
      }

      const companyResult = await client.query(
        `INSERT INTO companies (name, vat_number, address, city, country, postal_code, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending') RETURNING id`,
        [company_name, company_vat, company_address, company_city, company_country, company_postal_code]
      );
      companyId = companyResult.rows[0].id;

      // Create a usable dispatcher workspace in the same transaction. Further
      // workspace types can still be added in setup, but a new owner must not
      // land in a navigation shell with no enabled modules.
      const baseSlug = (company_name as string)
        .toLowerCase().normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'workspace';
      const workspaceSlug = `${baseSlug}-${(companyId as string).slice(0, 8)}`;
      await client.query(
        `INSERT INTO workspaces (company_id, name, slug, header_title, kind, enabled_modules)
         VALUES ($1, $2, $3, $2, 'dispatcher', $4::jsonb)`,
        [companyId, company_name, workspaceSlug, JSON.stringify(KIND_SEED_MODULES.dispatcher)]
      );
    }

    // Hash password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // The user who creates a company is its owner — assigned the 'admin' role so
    // they can complete workspace setup (pick types) and manage branding. Admin
    // is already treated as a superset of carrier/shipper in route guards.
    // Users who join an existing company later keep their carrier/shipper role.
    const effectiveRole = companyId ? 'admin' : role;

    // Create user
    const userResult = await client.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, phone, company_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, email, first_name, last_name, role`,
      [email, passwordHash, first_name, last_name, effectiveRole, phone, companyId]
    );

    const newUser = userResult.rows[0];

    // Create default preferences
    await client.query(
      `INSERT INTO user_preferences (user_id) VALUES ($1)`,
      [newUser.id]
    );

    // Optional: Create email verification token
    const verificationToken = uuidv4();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24 hours expiry
    
    await client.query(
      `INSERT INTO auth_tokens (user_id, token, type, expires_at) VALUES ($1, $2, 'email_verification', $3)`,
      [newUser.id, verificationToken, expiresAt]
    );

    await client.query('COMMIT');
    inTransaction = false;

    // Event spine: record workspace creation after the transaction commits.
    if (companyId) {
      await recordEvent({
        tenantId: companyId,
        actorId: newUser.id,
        verb: 'workspace.created',
        objectType: 'workspace',
        payload: { via: 'signup', company_name },
      }).catch(() => console.error('[Signup] Workspace event could not be recorded'));
    }

    // Deliver email verification link after commit; failure is non-fatal and must not leak tokens
    try {
      const delivery = await mailer.sendVerificationEmail(email, verificationToken);
      if (!delivery.delivered && delivery.reason !== 'unconfigured') {
        console.warn(`[Signup] Verification email delivery failed (provider=${delivery.provider}, reason=${delivery.reason ?? 'unknown'})`);
      }
    } catch {
      console.warn('[Signup] Verification email delivery failed unexpectedly');
    }

    res.status(201).json({
      message: 'User registered successfully',
      user: newUser 
    });

  } catch (error: unknown) {
    if (inTransaction) await client?.query('ROLLBACK').catch(() => undefined);
    const duplicate = typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
    if (duplicate) return res.status(409).json({ error: 'Email already registered' });
    console.error('[Signup] Account creation failed');
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client?.release();
  }
};

// Login
export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Find user
    const result = await db.query(
      `SELECT * FROM users WHERE LOWER(email) = $1`,
      [email.trim().toLowerCase()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = result.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // TODO: Handle 2FA check here if enabled

    // Generate JWT with per-token jti (single-session logout) and user
    // token_version (`tv`, bumped on password reset / logout-all).
    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        company_id: user.company_id,
        is_verified: user.is_verified,
        jti: uuidv4(),
        tv: Number(user.token_version ?? 0),
      },
      getJwtSecret(),
      { expiresIn: JWT_EXPIRES_IN }
    );

    // Remove credential / internal session fields from response
    delete user.password_hash;
    delete user.two_factor_secret;
    delete user.token_version;

    res.status(200).json({
      message: 'Logged in successfully',
      token,
      user
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Logout (revokes current JWT via jti, or increments token_version when body.all === true)
export const logout = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const authHeader = req.headers['authorization'];
    const rawToken = authHeader && authHeader.split(' ')[1];
    const decoded = rawToken ? jwt.decode(rawToken) : null;
    const jti = decoded && typeof decoded === 'object' && typeof decoded.jti === 'string' && decoded.jti
      ? decoded.jti
      : null;
    const exp = decoded && typeof decoded === 'object' && typeof decoded.exp === 'number'
      ? decoded.exp
      : null;
    const revokeAll = req.body?.all === true || !jti || exp === null;

    if (revokeAll) {
      await db.query(
        `UPDATE users SET token_version = COALESCE(token_version, 0) + 1, updated_at = NOW() WHERE id = $1`,
        [userId],
      );
      return res.status(200).json({ message: 'Logged out from all sessions', scope: 'all' });
    }

    await withTransaction(async (client) => {
      await client.query(`DELETE FROM revoked_jwt_tokens WHERE expires_at <= NOW()`);
      await client.query(
        `INSERT INTO revoked_jwt_tokens (jti, user_id, expires_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (jti) DO NOTHING`,
        [jti, userId, new Date(exp * 1000)],
      );
    });

    res.status(200).json({ message: 'Logged out successfully', scope: 'session' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Verify Email
export const verifyEmail = async (req: Request, res: Response) => {
  try {
    const { token } = req.body ?? {};

    if (typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({ error: 'Token is required' });
    }

    const verified = await withTransaction(async (client) => {
      const consumed = await client.query<{ user_id: string }>(
        `DELETE FROM auth_tokens
         WHERE token = $1 AND type = 'email_verification' AND expires_at > NOW()
         RETURNING user_id`,
        [token.trim()],
      );
      if (consumed.rows.length === 0) return false;
      await client.query(
        `UPDATE users SET is_verified = TRUE, updated_at = NOW() WHERE id = $1`,
        [consumed.rows[0].user_id],
      );
      return true;
    });

    if (!verified) {
      return res.status(400).json({ error: 'Invalid or expired token' });
    }

    res.status(200).json({ message: 'Email verified successfully' });
  } catch (error) {
    console.error('Verify email error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Forgot Password
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body ?? {};

    if (typeof email !== 'string' || !email.trim()) {
      return res.status(200).json({ message: 'If that email is registered, you will receive a reset link' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const result = await db.query(`SELECT id FROM users WHERE LOWER(email) = $1`, [normalizedEmail]);
    if (result.rows.length === 0) {
      return res.status(200).json({ message: 'If that email is registered, you will receive a reset link' });
    }

    const userId = result.rows[0].id;
    const resetToken = uuidv4();
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 30);

    await withTransaction(async (client) => {
      await client.query(`DELETE FROM auth_tokens WHERE user_id = $1 AND type = 'password_reset'`, [userId]);
      await client.query(
        `INSERT INTO auth_tokens (user_id, token, type, expires_at) VALUES ($1, $2, 'password_reset', $3)`,
        [userId, resetToken, expiresAt],
      );
    });

    try {
      const delivery = await mailer.sendPasswordResetEmail(normalizedEmail, resetToken);
      if (!delivery.delivered && delivery.reason !== 'unconfigured') {
        console.warn(`[ForgotPassword] Reset email delivery failed (provider=${delivery.provider}, reason=${delivery.reason ?? 'unknown'})`);
      }
    } catch {
      console.warn('[ForgotPassword] Reset email delivery failed unexpectedly');
    }

    res.status(200).json({ message: 'If that email is registered, you will receive a reset link' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Reset Password (atomically consumes token and increments token_version so
// previously issued JWTs and open sockets lose access immediately)
export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { token, newPassword } = req.body ?? {};

    if (typeof token !== 'string' || !token.trim() || typeof newPassword !== 'string' || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long' });
    }

    if (Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({ error: 'Password must be at most 72 bytes long' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    const updated = await withTransaction(async (client) => {
      const consumed = await client.query<{ user_id: string }>(
        `DELETE FROM auth_tokens
         WHERE token = $1 AND type = 'password_reset' AND expires_at > NOW()
         RETURNING user_id`,
        [token.trim()],
      );
      if (consumed.rows.length === 0) return false;
      await client.query(
        `UPDATE users
         SET password_hash = $1,
             token_version = COALESCE(token_version, 0) + 1,
             updated_at = NOW()
         WHERE id = $2`,
        [passwordHash, consumed.rows[0].user_id],
      );
      return true;
    });

    if (!updated) {
      return res.status(400).json({ error: 'Invalid or expired token' });
    }

    res.status(200).json({ message: 'Password reset successfully' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get current session user — validates the JWT (via authenticateToken middleware)
// and returns the canonical user object. Frontends call this on load to confirm
// the session is real rather than trusting a client-decoded token. Underpins SSO.
export const getMe = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const result = await db.query(
      `SELECT id, email, first_name, last_name, role, phone, company_id,
              subscription, is_verified, avatar_url
       FROM users WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.status(200).json({ user: result.rows[0] });
  } catch (error) {
    console.error('Get me error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
