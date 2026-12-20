import type { Express, Response } from 'express';
import { count, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  calls,
  conversations,
  messages,
  pages,
  platformAnnouncements,
  posts,
  reports,
  users,
  type UserRole,
} from '../../db/schema.ts';
import { formatError } from '../../lib/security.ts';
import { logAudit, requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import { getOnlineUserCount } from '../realtime.ts';
import { getDirectorySizeBytes } from '../uploads.ts';

const STAFF_ROLES: UserRole[] = ['moderator', 'admin', 'super_admin'];
const ADMIN_ROLES: UserRole[] = ['admin', 'super_admin'];

export function registerAdminRoutes(app: Express): void {
  // Overview metrics
  app.get('/api/admin/overview', requireAuth, requireRole(STAFF_ROLES), async (_req, res) => {
    try {
      const [
        totalUsersRes,
        totalPostsRes,
        totalMessagesRes,
        totalCallsRes,
        totalGroupsRes,
        pendingReportsRes,
      ] = await Promise.all([
        db.select({ value: count() }).from(users),
        db.select({ value: count() }).from(posts),
        db.select({ value: count() }).from(messages),
        db.select({ value: count() }).from(calls),
        db.select({ value: count() }).from(conversations).where(inArray(conversations.type, ['group', 'community', 'announcement'])),
        db.select({ value: count() }).from(reports).where(eq(reports.status, 'pending')),
      ]);

      res.json({
        stats: {
          totalUsers: Number(totalUsersRes[0]?.value ?? 0),
          onlineUsers: getOnlineUserCount(),
          totalPosts: Number(totalPostsRes[0]?.value ?? 0),
          totalMessages: Number(totalMessagesRes[0]?.value ?? 0),
          totalCalls: Number(totalCallsRes[0]?.value ?? 0),
          totalGroups: Number(totalGroupsRes[0]?.value ?? 0),
          pendingReports: Number(pendingReportsRes[0]?.value ?? 0),
          storageBytes: getDirectorySizeBytes(),
          turnConfigured: Boolean(process.env['TURN_SERVER_URL']),
          liveKitConfigured: Boolean(process.env['LIVEKIT_URL']),
          smtpConfigured: Boolean(process.env['SMTP_HOST']),
        },
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // User management
  app.get('/api/admin/users', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const q = String(req.query.q ?? '').trim().toLowerCase();
      const rows = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          email: users.email,
          role: users.role,
          authProvider: users.authProvider,
          isVerified: users.isVerified,
          isSuspended: users.isSuspended,
          isBanned: users.isBanned,
          twoFactorEnabled: users.twoFactorEnabled,
          isOnline: users.isOnline,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(200);

      const filtered = q
        ? rows.filter((u) => `${u.fullName} ${u.username} ${u.email}`.toLowerCase().includes(q))
        : rows;
      res.json({ users: filtered });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/admin/users/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const targetId = Number(req.params.id);
      const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
      if (typeof req.body?.isVerified === 'boolean') updates.isVerified = req.body.isVerified;
      if (typeof req.body?.isSuspended === 'boolean') updates.isSuspended = req.body.isSuspended;
      if (typeof req.body?.isBanned === 'boolean') updates.isBanned = req.body.isBanned;
      if (typeof req.body?.role === 'string' && ['user', 'moderator', 'admin', 'super_admin'].includes(req.body.role)) {
        if (me.role !== 'super_admin') {
          res.status(403).json({ error: 'Only super administrators can change user roles.' });
          return;
        }
        updates.role = req.body.role as UserRole;
      }

      const [updated] = await db.update(users).set(updates).where(eq(users.id, targetId)).returning({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        role: users.role,
        isVerified: users.isVerified,
        isSuspended: users.isSuspended,
        isBanned: users.isBanned,
      });
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      await logAudit(me.id, 'admin.user_updated', 'user', targetId, req.body ?? {});
      res.json({ user: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Reports moderation queue
  app.get('/api/admin/reports', requireAuth, requireRole(STAFF_ROLES), async (_req, res) => {
    try {
      const rows = await db
        .select({ report: reports, reporter: users })
        .from(reports)
        .innerJoin(users, eq(reports.reporterId, users.id))
        .orderBy(desc(reports.createdAt))
        .limit(100);
      res.json({
        reports: rows.map((r) => ({
          ...r.report,
          reporterName: r.reporter.fullName,
          reporterUsername: r.reporter.username,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/admin/reports/:id', requireAuth, requireRole(STAFF_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = ['pending', 'reviewed', 'resolved', 'dismissed'].includes(req.body?.status) ? req.body.status : 'resolved';
      const notes = String(req.body?.resolutionNotes ?? '').slice(0, 600);
      const [updated] = await db
        .update(reports)
        .set({ status, resolutionNotes: notes, reviewedById: req.currentUser!.id, updatedAt: new Date() })
        .where(eq(reports.id, id))
        .returning();
      await logAudit(req.currentUser!.id, 'admin.report_updated', 'report', id, { status });
      res.json({ report: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Groups & Pages moderation
  app.get('/api/admin/groups', requireAuth, requireRole(STAFF_ROLES), async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(conversations)
        .where(inArray(conversations.type, ['group', 'community', 'announcement']))
        .orderBy(desc(conversations.createdAt));
      res.json({ groups: rows });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/admin/groups/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(conversations).where(eq(conversations.id, id));
      await logAudit(req.currentUser!.id, 'admin.group_deleted', 'conversation', id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.get('/api/admin/pages', requireAuth, requireRole(STAFF_ROLES), async (_req, res) => {
    try {
      const rows = await db.select().from(pages).orderBy(desc(pages.createdAt));
      res.json({ pages: rows });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/admin/pages/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [updated] = await db
        .update(pages)
        .set({ isVerified: Boolean(req.body?.isVerified) })
        .where(eq(pages.id, id))
        .returning();
      res.json({ page: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Announcements
  app.get('/api/admin/announcements', requireAuth, requireRole(STAFF_ROLES), async (_req, res) => {
    try {
      const rows = await db.select().from(platformAnnouncements).orderBy(desc(platformAnnouncements.createdAt));
      res.json({ announcements: rows });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/admin/announcements', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const title = String(req.body?.title ?? '').trim();
      const body = String(req.body?.body ?? '').trim();
      if (!title || !body) {
        res.status(400).json({ error: 'Title and message are required.' });
        return;
      }
      const [created] = await db
        .insert(platformAnnouncements)
        .values({
          authorId: req.currentUser!.id,
          title: title.slice(0, 140),
          body: body.slice(0, 1000),
          severity: req.body?.severity === 'warning' ? 'warning' : 'info',
        })
        .returning();
      await logAudit(req.currentUser!.id, 'admin.announcement_created', 'announcement', created.id);
      res.status(201).json({ announcement: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/admin/announcements/:id', requireAuth, requireRole(ADMIN_ROLES), async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [updated] = await db
        .update(platformAnnouncements)
        .set({ isActive: Boolean(req.body?.isActive) })
        .where(eq(platformAnnouncements.id, id))
        .returning();
      res.json({ announcement: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Security & Audit logs
  app.get('/api/admin/audit-logs', requireAuth, requireRole(STAFF_ROLES), async (_req, res) => {
    try {
      const rows = await db
        .select({ log: auditLogs, actor: users })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorId, users.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(120);
      res.json({
        logs: rows.map((r) => ({
          ...r.log,
          actorName: r.actor?.fullName ?? 'System',
          actorUsername: r.actor?.username ?? null,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });
}
