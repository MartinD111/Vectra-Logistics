import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { bindIo } from './bus';
import { getJwtSecret } from '../config/secrets';
import { db } from '../db';
import { canAccessCapacity, canAccessChat, canAccessShipment, isResourceId } from '../auth/resource-access';

interface SocketUser { id: string; role: string; company_id: string | null; expiresAt: number }

interface AuthSocket extends Socket {
  data: { user?: SocketUser };
}

interface SocketMembership {
  id: string;
  role: string;
  company_id: string | null;
}

const MEMBERSHIP_RECHECK_INTERVAL_MS = 3_000;
const MEMBERSHIP_QUERY_TIMEOUT_MS = 1_500;

async function loadCurrentMembership(userId: string): Promise<SocketMembership | null> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    const timeoutResult = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Membership lookup timed out')), MEMBERSHIP_QUERY_TIMEOUT_MS);
      timeout.unref();
    });
    const result = await Promise.race([
      db.query<SocketMembership>(
        'SELECT id, role, company_id FROM users WHERE id = $1',
        [userId],
      ),
      timeoutResult,
    ]);
    return result.rows[0] ?? null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function membershipMatchesSession(current: SocketMembership, session: SocketUser): boolean {
  return current.id === session.id
    && current.role === session.role
    && current.company_id === session.company_id;
}

async function canJoinRoom(user: SocketUser, room: string): Promise<boolean> {
  if (room === `user:${user.id}` || (user.company_id && room === `company:${user.company_id}`)) return true;
  const [kind, id, extra] = room.split(':');
  if (extra !== undefined || !isResourceId(id)) return false;
  switch (kind) {
    case 'shipment': return canAccessShipment(user, id);
    case 'capacity': return canAccessCapacity(user, id);
    case 'chat': return canAccessChat(user, id);
    default: return false;
  }
}

export function configureSocket(io: Server): void {
  bindIo(io);

  io.use((socket: AuthSocket, next) => {
    const header = socket.handshake.headers.authorization;
    const token = socket.handshake.auth?.token ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (typeof token !== 'string' || !token) return next(new Error('Authentication required'));

    void (async () => {
      const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
      if (typeof payload === 'string' || !isResourceId(payload.id) || typeof payload.exp !== 'number') {
        throw new Error('Invalid session');
      }
      const membership = await loadCurrentMembership(payload.id);
      if (!membership) throw new Error('Invalid session');
      socket.data.user = { ...membership, expiresAt: payload.exp * 1000 };
      next();
    })().catch(() => next(new Error('Invalid session')));
  });

  io.on('connection', (socket: AuthSocket) => {
    const user = socket.data.user;
    if (!user || user.expiresAt <= Date.now()) { socket.disconnect(true); return; }
    void socket.join(`user:${user.id}`);
    if (user.company_id) void socket.join(`company:${user.company_id}`);

    let revoked = false;
    let checkingMembership = false;
    let membershipTimer: NodeJS.Timeout | undefined;
    let expiryTimer: NodeJS.Timeout | undefined;

    const clearTimers = () => {
      if (membershipTimer) clearInterval(membershipTimer);
      if (expiryTimer) clearTimeout(expiryTimer);
    };

    const revokePrivateAccess = async () => {
      if (revoked) return;
      revoked = true;
      clearTimers();
      // Remove private rooms before disconnecting so no later room broadcast
      // can be delivered through the adapter during socket teardown.
      for (const room of [...socket.rooms]) {
        if (room !== socket.id) await socket.leave(room);
      }
      socket.disconnect(true);
    };

    const revalidateMembership = async (onInvalid?: () => void): Promise<SocketUser | null> => {
      const revoke = async () => {
        onInvalid?.();
        await revokePrivateAccess();
      };
      if (revoked || !socket.connected || user.expiresAt <= Date.now()) {
        await revoke();
        return null;
      }
      try {
        const current = await loadCurrentMembership(user.id);
        if (!current || !membershipMatchesSession(current, user)) {
          await revoke();
          return null;
        }
        return { ...current, expiresAt: user.expiresAt };
      } catch {
        // Authority cannot be verified, so an open private session is revoked.
        await revoke();
        return null;
      }
    };

    // A long-running tab must not retain private events after its session expires.
    expiryTimer = setTimeout(() => { void revokePrivateAccess(); }, Math.min(user.expiresAt - Date.now(), 2_147_483_647));
    expiryTimer.unref();
    membershipTimer = setInterval(() => {
      if (checkingMembership || revoked) return;
      checkingMembership = true;
      void revalidateMembership().finally(() => { checkingMembership = false; });
    }, MEMBERSHIP_RECHECK_INTERVAL_MS);
    membershipTimer.unref();

    socket.on('disconnect', clearTimers);

    socket.on('join', (room: unknown, acknowledge?: (result: { ok: boolean }) => void) => {
      const reply = (ok: boolean) => { if (typeof acknowledge === 'function') acknowledge({ ok }); };
      if (typeof room !== 'string' || room.length > 100 || socket.rooms.size >= 100 || user.expiresAt <= Date.now()) {
        reply(false);
        return;
      }
      void (async () => {
        const current = await revalidateMembership(() => reply(false));
        if (!current) return;
        let allowed = false;
        try {
          allowed = await canJoinRoom(current, room);
        } catch {
          // Resource authorization failure denies this join; no room is added.
          reply(false);
          return;
        }
        if (!allowed || !socket.connected || revoked || user.expiresAt <= Date.now()) {
          reply(false);
          return;
        }
        await socket.join(room);
        reply(true);
      })().catch(() => { reply(false); void revokePrivateAccess(); });
    });

    socket.on('leave', (room: unknown) => {
      if (typeof room === 'string' && room !== socket.id) void socket.leave(room);
    });
  });
}
