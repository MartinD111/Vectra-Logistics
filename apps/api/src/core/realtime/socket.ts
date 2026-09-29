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
      const { rows } = await db.query<{ id: string; role: string; company_id: string | null }>(
        'SELECT id, role, company_id FROM users WHERE id = $1', [payload.id],
      );
      if (!rows[0]) throw new Error('Invalid session');
      socket.data.user = { ...rows[0], expiresAt: payload.exp * 1000 };
      next();
    })().catch(() => next(new Error('Invalid session')));
  });

  io.on('connection', (socket: AuthSocket) => {
    const user = socket.data.user;
    if (!user || user.expiresAt <= Date.now()) { socket.disconnect(true); return; }
    void socket.join(`user:${user.id}`);
    if (user.company_id) void socket.join(`company:${user.company_id}`);

    // A long-running tab must not retain private events after its session expires.
    const expiryTimer = setTimeout(() => socket.disconnect(true), Math.min(user.expiresAt - Date.now(), 2_147_483_647));
    expiryTimer.unref();
    socket.on('disconnect', () => clearTimeout(expiryTimer));

    socket.on('join', (room: unknown, acknowledge?: (result: { ok: boolean }) => void) => {
      const reply = (ok: boolean) => { if (typeof acknowledge === 'function') acknowledge({ ok }); };
      if (typeof room !== 'string' || room.length > 100 || socket.rooms.size >= 100 || user.expiresAt <= Date.now()) {
        reply(false);
        return;
      }
      void canJoinRoom(user, room).then(async (allowed) => {
        if (!allowed || !socket.connected || user.expiresAt <= Date.now()) { reply(false); return; }
        await socket.join(room);
        reply(true);
      }).catch(() => reply(false));
    });

    socket.on('leave', (room: unknown) => {
      if (typeof room === 'string' && room !== socket.id) void socket.leave(room);
    });
  });
}
