import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db';
import { getJwtSecret } from '../config/secrets';
import {
  buildRequestContext,
  resolveRequestId,
  type RequestUser,
  type RequestContext,
} from './request-context';

export interface AuthRequest extends Request {
  user?: RequestUser;
  context?: RequestContext;
}

interface AuthenticatedUserRow extends RequestUser {}

const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const authenticateToken = (req: AuthRequest, res: Response, next: NextFunction): void => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    res.status(401).json({ error: 'Access token required' });
    return;
  }

  jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }, (err, payload) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    if (typeof payload === 'string' || !payload || typeof payload.id !== 'string'
      || !USER_ID_PATTERN.test(payload.id)) {
      return res.status(401).json({ error: 'Invalid session' });
    }

    // The JWT identifies the subject only. Role, tenant, and verification are
    // read from the current membership row so removals and role changes apply
    // to the very next request, even while a previously issued token is valid.
    void db.query<AuthenticatedUserRow>(
      'SELECT id, role, company_id, is_verified FROM users WHERE id = $1',
      [payload.id],
    ).then(({ rows }) => {
      const user = rows[0];
      if (!user) {
        res.status(401).json({ error: 'Invalid session' });
        return;
      }

      req.user = user;
      req.context = buildRequestContext(user, resolveRequestId(req));
      next();
    }).catch(() => {
      // A membership lookup failure must never fall back to token claims.
      res.status(503).json({ error: 'Unable to verify current membership' });
    });
  });
};

export const requireRole = (roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Forbidden: requires one of roles ${roles.join(', ')}` });
    }

    next();
  };
};

export const requireVerified = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!req.user.is_verified) {
    return res.status(403).json({ error: 'Forbidden: email verification required' });
  }

  next();
};
