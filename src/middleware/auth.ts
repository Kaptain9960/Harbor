import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  blocks,
  notifications,
  userSessions,
  users,
  type NotificationPreferences,
  type UserPrivacySettings,
  type UserRole,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { generateCode, sha256 } from '../lib/security.ts';

export const SESSION_COOKIE_NAME = 'harbor_session';
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type SafeUserRecord = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  currentUser?: SafeUserRecord;
  sessionId?: number;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export function serializeUser(
  user: SafeUserRecord,
  options: { viewerId?: number | null; isFriend?: boolean; includePrivate?: boolean } = {},
) {
  const { viewerId, isFriend = false, includePrivate = false } = options;
  const isSelf = includePrivate || (viewerId !== undefined && viewerId === user.id);
  const privacy: UserPrivacySettings = user.privacySettings;
  const canSee = (setting: 'public' | 'friends' | 'private') =>
    isSelf || setting === 'public' || (setting === 'friends' && isFriend);

  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: canSee(privacy.emailVisibility) ? user.email : null,
    phone: canSee(privacy.phoneVisibility) ? user.phone : null,
    dateOfBirth: canSee(privacy.birthdayVisibility) ? user.dateOfBirth : null,
    gender: isSelf ? user.gender : null,
    authProvider: user.authProvider,
    avatarUrl: user.avatarUrl,
    coverUrl: user.coverUrl,
    bio: user.bio,
    location: user.location,
    website: user.website,
    role: user.role,
    isVerified: user.isVerified,
    isSuspended: isSelf ? user.isSuspended : undefined,
    isBanned: isSelf ? user.isBanned : undefined,
    emailVerified: isSelf ? user.emailVerified : undefined,
    phoneVerified: isSelf ? user.phoneVerified : undefined,
    twoFactorEnabled: isSelf ? user.twoFactorEnabled : undefined,
    inviteCode: isSelf ? user.inviteCode : undefined,
    publicKeyJwk: user.publicKeyJwk ?? null,
    privacySettings: isSelf ? privacy : undefined,
    notificationPrefs: isSelf ? (user.notificationPrefs as NotificationPreferences) : undefined,
    themePreference: isSelf ? user.themePreference : undefined,
    isOnline: isSelf || privacy.showOnlineStatus ? user.isOnline : false,
    lastSeenAt: isSelf || privacy.showLastSeen ? user.lastSeenAt : null,
    createdAt: user.createdAt,
  };
}

export function isOwnerAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const configured = (process.env['ADMIN_EMAIL'] ?? '').trim().toLowerCase();
  if (configured && normalized === configured) return true;
  return normalized === 'divineigwesi1184@gmail.com';
}

export async function generateUniqueInviteCode(): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const code = generateCode(8);
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.inviteCode, code)).limit(1);
    if (!existing.length) return code;
  }
  return `${generateCode(6)}${Date.now().toString(36).slice(-4)}`;
}

export async function authenticateToken(rawToken: string): Promise<{ user: SafeUserRecord; sessionId?: number } | null> {
  if (!rawToken) return null;

  // 1. Check Harbor session token hash in PostgreSQL
  const tokenHash = sha256(rawToken);
  const sessions = await db
    .select({
      sessionId: userSessions.id,
      user: users,
    })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (sessions.length) {
    return { user: sessions[0].user, sessionId: sessions[0].sessionId };
  }

  // 2. Fallback: verify Firebase ID token cryptographically
  try {
    const decoded = await adminAuth.verifyIdToken(rawToken);
    const byUid = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (byUid.length) {
      return { user: byUid[0] };
    }
  } catch {
    // Invalid token
  }

  return null;
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    let token = '';
    let usedCookie = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice('Bearer '.length).trim();
    } else {
      const cookies = parseCookieHeader(req.headers.cookie);
      if (cookies[SESSION_COOKIE_NAME]) {
        token = cookies[SESSION_COOKIE_NAME];
        usedCookie = true;
      }
    }

    if (!token) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }

    // Basic CSRF safeguard on cookie-authenticated mutations
    if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const requestedWith = req.headers['x-requested-with'];
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      let originOk = false;
      if (origin && host) {
        try {
          originOk = new URL(origin).host === String(host);
        } catch {
          originOk = false;
        }
      }
      if (!requestedWith && !originOk) {
        res.status(403).json({ error: 'Request origin verification failed.' });
        return;
      }
    }

    const found = await authenticateToken(token);
    if (!found) {
      res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
      return;
    }

    if (found.user.isBanned) {
      res.status(403).json({ error: 'This account has been banned for violating platform policies.' });
      return;
    }
    if (found.user.isSuspended) {
      res.status(403).json({ error: 'This account is currently suspended.' });
      return;
    }

    req.currentUser = found.user;
    req.sessionId = found.sessionId;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice('Bearer '.length).trim();
    } else {
      const cookies = parseCookieHeader(req.headers.cookie);
      token = cookies[SESSION_COOKIE_NAME] ?? '';
    }
    if (token) {
      const found = await authenticateToken(token);
      if (found && !found.user.isBanned && !found.user.isSuspended) {
        req.currentUser = found.user;
        req.sessionId = found.sessionId;
      }
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
};

export function requireRole(roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !roles.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

export async function logAudit(
  actorId: number | null,
  action: string,
  targetType: string,
  targetId: string | number,
  metadataJson: Record<string, unknown> = {},
  ipAddress = '',
) {
  try {
    await db.insert(auditLogs).values({
      actorId,
      action,
      targetType,
      targetId: String(targetId),
      metadataJson,
      ipAddress,
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

export async function createNotification(input: {
  userId: number;
  actorId?: number | null;
  type: string;
  title: string;
  body?: string;
  entityType?: string;
  entityId?: number;
}) {
  if (input.actorId && input.actorId === input.userId) return null;
  try {
    const [inserted] = await db
      .insert(notifications)
      .values({
        userId: input.userId,
        actorId: input.actorId ?? null,
        type: input.type,
        title: input.title,
        body: input.body ?? '',
        entityType: input.entityType,
        entityId: input.entityId,
      })
      .returning();
    return inserted;
  } catch (err) {
    console.error('Failed to create notification:', err);
    return null;
  }
}

export async function getBlockedUserIds(userId: number): Promise<Set<number>> {
  const rows = await db
    .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
    .from(blocks);
  const set = new Set<number>();
  for (const r of rows) {
    if (r.blockerId === userId) set.add(r.blockedId);
    if (r.blockedId === userId) set.add(r.blockerId);
  }
  return set;
}
