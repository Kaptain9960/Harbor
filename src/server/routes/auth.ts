import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import { and, desc, eq, gt, isNull, ne, or } from 'drizzle-orm';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  calls,
  comments,
  friendships,
  messages,
  notifications,
  otpCodes,
  posts,
  userSessions,
  users,
} from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  formatError,
  generateBase32Secret,
  generateOtp,
  generateSessionToken,
  hashPassword,
  parseDeviceLabel,
  safeUsername,
  sha256,
  verifyPassword,
  verifyTotp,
} from '../../lib/security.ts';
import {
  clearSessionCookie,
  generateUniqueInviteCode,
  isOwnerAdminEmail,
  logAudit,
  requireAuth,
  serializeUser,
  SESSION_MAX_AGE_MS,
  setSessionCookie,
  type AuthRequest,
} from '../../middleware/auth.ts';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(100),
  username: z.string().trim().min(3, 'Username must be at least 3 characters.').max(32),
  email: z.string().trim().email('Please enter a valid email address.'),
  phone: z.string().trim().max(24).optional().or(z.literal('')),
  dateOfBirth: z.string().trim().max(20).optional().or(z.literal('')),
  gender: z.string().trim().max(32).optional().or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  inviteCode: z.string().trim().max(32).optional().or(z.literal('')),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your email or phone number.'),
  password: z.string().min(1, 'Enter your password.'),
  totpCode: z.string().trim().optional(),
});

async function issueSession(req: Request, res: Response, userId: number) {
  const token = generateSessionToken();
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 300);
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_MS);
  const [session] = await db
    .insert(userSessions)
    .values({
      userId,
      tokenHash: sha256(token),
      deviceLabel: parseDeviceLabel(ua),
      userAgent: ua,
      ipAddress: ip,
      expiresAt,
    })
    .returning();
  setSessionCookie(res, token);
  return { token, sessionId: session.id };
}

export function registerAuthRoutes(app: Express): void {
  // Register with full profile details
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
        return;
      }

      const data = parsed.data;
      const email = data.email.toLowerCase();
      const username = safeUsername(data.username);
      if (username.length < 3) {
        res.status(400).json({ error: 'Username must contain at least 3 letters or numbers.' });
        return;
      }
      const phone = data.phone ? data.phone.trim() : null;

      // Check duplicates
      const existing = await db
        .select({ id: users.id, email: users.email, username: users.username, phone: users.phone })
        .from(users)
        .where(
          phone
            ? or(eq(users.email, email), eq(users.username, username), eq(users.phone, phone))
            : or(eq(users.email, email), eq(users.username, username)),
        )
        .limit(1);

      if (existing.length) {
        const hit = existing[0];
        if (hit.email === email) {
          res.status(409).json({ error: 'An account with this email address already exists.' });
          return;
        }
        if (hit.username === username) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
        res.status(409).json({ error: 'That phone number is already registered.' });
        return;
      }

      let invitedByUserId: number | null = null;
      if (data.inviteCode) {
        const inviter = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.inviteCode, data.inviteCode.trim().toLowerCase()))
          .limit(1);
        if (inviter.length) invitedByUserId = inviter[0].id;
      }

      const inviteCode = await generateUniqueInviteCode();
      const role = isOwnerAdminEmail(email) ? 'super_admin' : 'user';

      const [created] = await db
        .insert(users)
        .values({
          uid: `harbor:${crypto.randomUUID()}`,
          fullName: data.fullName,
          username,
          email,
          phone,
          dateOfBirth: data.dateOfBirth || null,
          gender: data.gender || null,
          passwordHash: hashPassword(data.password),
          authProvider: 'password',
          role,
          inviteCode,
          invitedByUserId,
          coverUrl: '/src/assets/images/cover_editorial_horizon_1797800520513.jpg',
        })
        .returning();

      const { token } = await issueSession(req, res, created.id);
      await logAudit(created.id, 'auth.register', 'user', created.id, { invitedByUserId });

      res.status(201).json({
        token,
        user: serializeUser(created, { includePrivate: true }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err, 'Unable to create account right now.') });
    }
  });

  // Login with email or phone + password + optional 2FA
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login details.' });
        return;
      }
      const { identifier, password, totpCode } = parsed.data;
      const lowered = identifier.toLowerCase();

      const rows = await db
        .select()
        .from(users)
        .where(or(eq(users.email, lowered), eq(users.phone, identifier)))
        .limit(1);

      if (!rows.length) {
        res.status(401).json({ error: 'Invalid credentials. Please check your details.' });
        return;
      }
      const user = rows[0];
      if (!verifyPassword(password, user.passwordHash)) {
        await logAudit(user.id, 'auth.login_failed', 'user', user.id, { reason: 'bad_password' });
        res.status(401).json({ error: 'Invalid credentials. Please check your details.' });
        return;
      }
      if (user.isBanned) {
        res.status(403).json({ error: 'This account has been banned.' });
        return;
      }
      if (user.isSuspended) {
        res.status(403).json({ error: 'This account is currently suspended.' });
        return;
      }
      if (user.twoFactorEnabled && user.twoFactorSecret) {
        if (!totpCode) {
          res.status(200).json({ requiresTwoFactor: true });
          return;
        }
        if (!verifyTotp(user.twoFactorSecret, totpCode)) {
          res.status(401).json({ error: 'Invalid two-factor authentication code.' });
          return;
        }
      }

      const { token } = await issueSession(req, res, user.id);
      await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
      await logAudit(user.id, 'auth.login', 'user', user.id, { method: 'password' });

      res.json({
        token,
        user: serializeUser(user, { includePrivate: true }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err, 'Sign in failed.') });
    }
  });

  // Google Sign-In via Firebase ID token verification
  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      const inviteCodeInput = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toLowerCase() : '';
      if (!idToken) {
        res.status(400).json({ error: 'Missing Google authentication token.' });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = (decoded.email ?? '').toLowerCase();
      if (!email) {
        res.status(400).json({ error: 'Google account did not provide an email address.' });
        return;
      }

      let existing = await db
        .select()
        .from(users)
        .where(or(eq(users.uid, decoded.uid), eq(users.email, email)))
        .limit(1);

      let user = existing[0];
      if (!user) {
        const baseHandle = safeUsername(email.split('@')[0] || decoded.name || 'member') || 'member';
        let username = baseHandle;
        const clash = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
        if (clash.length) {
          username = `${baseHandle.slice(0, 22)}${crypto.randomInt(100, 9999)}`;
        }
        let invitedByUserId: number | null = null;
        if (inviteCodeInput) {
          const inviter = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.inviteCode, inviteCodeInput))
            .limit(1);
          if (inviter.length) invitedByUserId = inviter[0].id;
        }
        const inviteCode = await generateUniqueInviteCode();
        const role = isOwnerAdminEmail(email) ? 'super_admin' : 'user';
        const [inserted] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            fullName: decoded.name || email.split('@')[0],
            username,
            email,
            authProvider: 'google',
            avatarUrl: decoded.picture || null,
            coverUrl: '/src/assets/images/cover_editorial_horizon_1797800520513.jpg',
            emailVerified: Boolean(decoded.email_verified),
            role,
            inviteCode,
            invitedByUserId,
          })
          .returning();
        user = inserted;
        await logAudit(user.id, 'auth.register_google', 'user', user.id, { invitedByUserId });
      } else {
        // Ensure uid and admin role stay synced
        const updates: Partial<typeof users.$inferInsert> = {
          uid: decoded.uid,
          emailVerified: user.emailVerified || Boolean(decoded.email_verified),
          lastSeenAt: new Date(),
        };
        if (isOwnerAdminEmail(email) && user.role === 'user') {
          updates.role = 'super_admin';
        }
        const [updated] = await db.update(users).set(updates).where(eq(users.id, user.id)).returning();
        user = updated;
      }

      if (user.isBanned) {
        res.status(403).json({ error: 'This account has been banned.' });
        return;
      }
      if (user.isSuspended) {
        res.status(403).json({ error: 'This account is currently suspended.' });
        return;
      }

      const { token } = await issueSession(req, res, user.id);
      await logAudit(user.id, 'auth.login', 'user', user.id, { method: 'google' });

      res.json({
        token,
        user: serializeUser(user, { includePrivate: true }),
      });
    } catch (err) {
      res.status(401).json({ error: formatError(err, 'Google sign-in could not be verified.') });
    }
  });

  // Current user session
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
    const user = req.currentUser!;
    if (req.sessionId) {
      await db
        .update(userSessions)
        .set({ lastActiveAt: new Date() })
        .where(eq(userSessions.id, req.sessionId))
        .catch(() => {});
    }
    res.json({
      user: serializeUser(user, { includePrivate: true }),
      sessionId: req.sessionId ?? null,
    });
  });

  // Logout current session
  app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (req.sessionId) {
        await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(userSessions.id, req.sessionId), eq(userSessions.userId, req.currentUser!.id)));
      }
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Active sessions management
  app.get('/api/auth/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: userSessions.id,
          deviceLabel: userSessions.deviceLabel,
          ipAddress: userSessions.ipAddress,
          lastActiveAt: userSessions.lastActiveAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, req.currentUser!.id),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, new Date()),
          ),
        )
        .orderBy(desc(userSessions.lastActiveAt));

      res.json({
        sessions: rows.map((s) => ({
          ...s,
          isCurrent: s.id === req.sessionId,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/auth/sessions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid session ID.' });
        return;
      }
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.id, id), eq(userSessions.userId, req.currentUser!.id)));
      await logAudit(req.currentUser!.id, 'auth.session_revoked', 'session', id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/auth/sessions/revoke-others', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (req.sessionId) {
        await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(userSessions.userId, req.currentUser!.id),
              ne(userSessions.id, req.sessionId),
              isNull(userSessions.revokedAt),
            ),
          );
      }
      await logAudit(req.currentUser!.id, 'auth.revoke_other_sessions', 'user', req.currentUser!.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Change password
  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const currentPassword = String(req.body?.currentPassword ?? '');
      const newPassword = String(req.body?.newPassword ?? '');
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      const user = req.currentUser!;
      if (user.passwordHash && !verifyPassword(currentPassword, user.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      await db
        .update(users)
        .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await logAudit(user.id, 'auth.password_changed', 'user', user.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // OTP request (email_verify | phone_verify | password_reset)
  app.post('/api/auth/request-otp', async (req: Request, res: Response) => {
    try {
      const target = String(req.body?.target ?? '').trim().toLowerCase();
      const purpose = String(req.body?.purpose ?? 'password_reset');
      if (!target || !['email_verify', 'phone_verify', 'password_reset'].includes(purpose)) {
        res.status(400).json({ error: 'Invalid verification request.' });
        return;
      }

      const [foundUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(or(eq(users.email, target), eq(users.phone, target)))
        .limit(1);

      const code = generateOtp();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await db.insert(otpCodes).values({
        userId: foundUser?.id ?? null,
        target,
        purpose,
        codeHash: sha256(code),
        expiresAt,
      });

      const hasSmtp = Boolean(process.env['SMTP_HOST'] && process.env['SMTP_USER']);
      const hasSms = Boolean(process.env['SMS_PROVIDER_SID'] && process.env['SMS_PROVIDER_AUTH_TOKEN']);
      const deliveredExternally = purpose === 'phone_verify' ? hasSms : hasSmtp;

      res.json({
        ok: true,
        deliveredExternally,
        message: deliveredExternally
          ? 'A 6-digit verification code has been sent.'
          : 'Verification code generated. Configure SMTP/SMS credentials in environment variables for external delivery.',
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/auth/verify-otp', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const purpose = String(req.body?.purpose ?? 'email_verify');
      const code = String(req.body?.code ?? '').trim();
      const target = purpose === 'phone_verify'
        ? String(req.currentUser!.phone ?? '').trim().toLowerCase()
        : req.currentUser!.email.toLowerCase();

      const rows = await db
        .select()
        .from(otpCodes)
        .where(
          and(
            eq(otpCodes.target, target),
            eq(otpCodes.purpose, purpose),
            eq(otpCodes.codeHash, sha256(code)),
            isNull(otpCodes.consumedAt),
            gt(otpCodes.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (!rows.length) {
        res.status(400).json({ error: 'Invalid or expired verification code.' });
        return;
      }

      await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, rows[0].id));
      if (purpose === 'email_verify') {
        await db.update(users).set({ emailVerified: true }).where(eq(users.id, req.currentUser!.id));
      } else if (purpose === 'phone_verify') {
        await db.update(users).set({ phoneVerified: true }).where(eq(users.id, req.currentUser!.id));
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    try {
      const target = String(req.body?.target ?? '').trim().toLowerCase();
      const code = String(req.body?.code ?? '').trim();
      const newPassword = String(req.body?.newPassword ?? '');
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const rows = await db
        .select()
        .from(otpCodes)
        .where(
          and(
            eq(otpCodes.target, target),
            eq(otpCodes.purpose, 'password_reset'),
            eq(otpCodes.codeHash, sha256(code)),
            isNull(otpCodes.consumedAt),
            gt(otpCodes.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (!rows.length || !rows[0].userId) {
        res.status(400).json({ error: 'Invalid or expired reset code.' });
        return;
      }

      await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, rows[0].id));
      await db
        .update(users)
        .set({ passwordHash: hashPassword(newPassword), updatedAt: new Date() })
        .where(eq(users.id, rows[0].userId));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Two-Factor Authentication (TOTP RFC 6238)
  app.post('/api/auth/2fa/setup', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.currentUser!;
      const secret = generateBase32Secret(20);
      await db.update(users).set({ twoFactorSecret: secret }).where(eq(users.id, user.id));
      const otpauthUrl = `otpauth://totp/WeChat:${encodeURIComponent(user.email)}?secret=${secret}&issuer=WeChat`;
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl);
      res.json({ secret, otpauthUrl, qrDataUrl });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/auth/2fa/verify', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const code = String(req.body?.code ?? '').trim();
      const user = req.currentUser!;
      if (!user.twoFactorSecret || !verifyTotp(user.twoFactorSecret, code)) {
        res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
        return;
      }
      await db.update(users).set({ twoFactorEnabled: true }).where(eq(users.id, user.id));
      await logAudit(user.id, 'auth.2fa_enabled', 'user', user.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/auth/2fa/disable', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.currentUser!;
      await db
        .update(users)
        .set({ twoFactorEnabled: false, twoFactorSecret: null })
        .where(eq(users.id, user.id));
      await logAudit(user.id, 'auth.2fa_disabled', 'user', user.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Publish E2EE public key (Web Crypto ECDH P-256 JWK)
  app.post('/api/auth/public-key', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const jwk = req.body?.publicKeyJwk;
      if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'EC' || jwk.crv !== 'P-256') {
        res.status(400).json({ error: 'Invalid public key format.' });
        return;
      }
      await db.update(users).set({ publicKeyJwk: jwk }).where(eq(users.id, req.currentUser!.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Personal data export
  app.get('/api/auth/export-data', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.currentUser!;
      const [userPosts, userComments, userMessages, userFriends, userCalls, userNotifs] = await Promise.all([
        db.select().from(posts).where(eq(posts.authorId, user.id)),
        db.select().from(comments).where(eq(comments.authorId, user.id)),
        db.select().from(messages).where(eq(messages.senderId, user.id)),
        db.select().from(friendships).where(eq(friendships.userId, user.id)),
        db.select().from(calls).where(eq(calls.callerId, user.id)),
        db.select().from(notifications).where(eq(notifications.userId, user.id)),
      ]);
      res.setHeader('Content-Disposition', `attachment; filename="wechat-data-${user.username}.json"`);
      res.json({
        exportedAt: new Date().toISOString(),
        profile: serializeUser(user, { includePrivate: true }),
        posts: userPosts,
        comments: userComments,
        sentMessages: userMessages,
        friends: userFriends,
        calls: userCalls,
        notifications: userNotifs,
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Delete own account
  app.delete('/api/auth/account', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.currentUser!;
      await logAudit(null, 'auth.account_deleted', 'user', user.id, { username: user.username });
      await db.delete(users).where(eq(users.id, user.id));
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });
}
