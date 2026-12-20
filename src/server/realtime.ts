import type { Server as HttpServer } from 'http';
import { eq } from 'drizzle-orm';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from '../db/index.ts';
import { conversationMembers, users } from '../db/schema.ts';
import { authenticateToken, parseCookieHeader, SESSION_COOKIE_NAME } from '../middleware/auth.ts';

interface SocketState {
  userId: number;
  fullName: string;
  username: string;
  joinedStreams: Set<number>;
}

const userSockets = new Map<number, Set<WebSocket>>();
const socketMeta = new WeakMap<WebSocket, SocketState>();
const streamRooms = new Map<number, Set<WebSocket>>();

export function isUserOnline(userId: number): boolean {
  const set = userSockets.get(userId);
  return !!set && set.size > 0;
}

export function getOnlineUserCount(): number {
  return userSockets.size;
}

export function emitToUser(userId: number, event: string, data: unknown): void {
  const set = userSockets.get(userId);
  if (!set) return;
  const payload = JSON.stringify({ event, data });
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

export function emitToUsers(userIds: Iterable<number>, event: string, data: unknown, excludeUserId?: number): void {
  const payload = JSON.stringify({ event, data });
  const visited = new Set<number>();
  for (const uid of userIds) {
    if (visited.has(uid) || (excludeUserId !== undefined && uid === excludeUserId)) continue;
    visited.add(uid);
    const set = userSockets.get(uid);
    if (!set) continue;
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

export function emitToStream(streamId: number, event: string, data: unknown): void {
  const room = streamRooms.get(streamId);
  if (!room) return;
  const payload = JSON.stringify({ event, data });
  for (const ws of room) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

export function broadcastPresence(userId: number, isOnline: boolean): void {
  const payload = JSON.stringify({
    event: 'presence:update',
    data: { userId, isOnline, lastSeenAt: new Date().toISOString() },
  });
  for (const [, set] of userSockets) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

export function attachWebSocketServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    const bindUser = async (userId: number, fullName: string, username: string) => {
      const existing = socketMeta.get(ws);
      if (existing) return;

      const meta: SocketState = { userId, fullName, username, joinedStreams: new Set() };
      socketMeta.set(ws, meta);

      let set = userSockets.get(userId);
      const wasOffline = !set || set.size === 0;
      if (!set) {
        set = new Set();
        userSockets.set(userId, set);
      }
      set.add(ws);

      ws.send(JSON.stringify({ event: 'auth:ok', data: { userId, onlineUserIds: Array.from(userSockets.keys()) } }));

      if (wasOffline) {
        await db
          .update(users)
          .set({ isOnline: true, lastSeenAt: new Date() })
          .where(eq(users.id, userId))
          .catch(() => {});
        broadcastPresence(userId, true);
      }
    };

    // Attempt cookie-based auth automatically on upgrade
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    if (cookieToken) {
      try {
        const found = await authenticateToken(cookieToken);
        if (found && !found.user.isBanned && !found.user.isSuspended) {
          await bindUser(found.user.id, found.user.fullName, found.user.username);
        }
      } catch {
        // Client can still authenticate via explicit auth frame
      }
    }

    ws.on('message', async (raw) => {
      let msg: { event?: string; data?: Record<string, unknown> };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const event = msg.event ?? '';
      const data = msg.data ?? {};

      if (event === 'ping') {
        ws.send(JSON.stringify({ event: 'pong', data: { ts: Date.now() } }));
        return;
      }

      if (event === 'auth') {
        const token = typeof data.token === 'string' ? data.token : '';
        const found = await authenticateToken(token);
        if (!found || found.user.isBanned || found.user.isSuspended) {
          ws.send(JSON.stringify({ event: 'auth:error', data: { error: 'Unauthorized' } }));
          return;
        }
        await bindUser(found.user.id, found.user.fullName, found.user.username);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;

      if (event === 'typing') {
        const conversationId = Number(data.conversationId);
        const isTyping = Boolean(data.isTyping);
        if (!Number.isFinite(conversationId)) return;
        const members = await db
          .select({ userId: conversationMembers.userId })
          .from(conversationMembers)
          .where(eq(conversationMembers.conversationId, conversationId));
        if (!members.some((m) => m.userId === meta.userId)) return;
        emitToUsers(
          members.map((m) => m.userId),
          'typing:update',
          { conversationId, userId: meta.userId, fullName: meta.fullName, isTyping },
          meta.userId,
        );
        return;
      }

      // Real WebRTC Signaling relay
      if (
        event === 'rtc:offer' ||
        event === 'rtc:answer' ||
        event === 'rtc:ice' ||
        event === 'call:signal' ||
        event === 'call:end' ||
        event === 'call:accept' ||
        event === 'call:reject'
      ) {
        const targetUserId = Number(data.targetUserId);
        if (!Number.isFinite(targetUserId)) return;
        emitToUser(targetUserId, event, {
          ...data,
          fromUserId: meta.userId,
          fromName: meta.fullName,
          fromUsername: meta.username,
        });
        return;
      }

      if (event === 'live:join') {
        const streamId = Number(data.streamId);
        if (!Number.isFinite(streamId)) return;
        let room = streamRooms.get(streamId);
        if (!room) {
          room = new Set();
          streamRooms.set(streamId, room);
        }
        room.add(ws);
        meta.joinedStreams.add(streamId);
        emitToStream(streamId, 'live:viewers', { streamId, viewerCount: room.size });
        return;
      }

      if (event === 'live:leave') {
        const streamId = Number(data.streamId);
        const room = streamRooms.get(streamId);
        if (room) {
          room.delete(ws);
          emitToStream(streamId, 'live:viewers', { streamId, viewerCount: room.size });
        }
        meta.joinedStreams.delete(streamId);
      }
    });

    ws.on('close', async () => {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      for (const streamId of meta.joinedStreams) {
        const room = streamRooms.get(streamId);
        if (room) {
          room.delete(ws);
          emitToStream(streamId, 'live:viewers', { streamId, viewerCount: room.size });
        }
      }
      const set = userSockets.get(meta.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(meta.userId);
          await db
            .update(users)
            .set({ isOnline: false, lastSeenAt: new Date() })
            .where(eq(users.id, meta.userId))
            .catch(() => {});
          broadcastPresence(meta.userId, false);
        }
      }
    });
  });

  return wss;
}
