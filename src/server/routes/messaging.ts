import type { Express, Response } from 'express';
import { and, asc, desc, eq, gt, ilike, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  callParticipants,
  calls,
  conversationMembers,
  conversations,
  messageAttachments,
  messageHidden,
  messageReactions,
  messageReceipts,
  messages,
  messageStars,
  users,
} from '../../db/schema.ts';
import { formatError, generateCode } from '../../lib/security.ts';
import {
  createNotification,
  getBlockedUserIds,
  requireAuth,
  serializeUser,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { emitToUser, emitToUsers } from '../realtime.ts';

async function getMemberIds(conversationId: number): Promise<number[]> {
  const rows = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId));
  return rows.map((r) => r.userId);
}

async function ensureMember(conversationId: number, userId: number) {
  const [m] = await db
    .select()
    .from(conversationMembers)
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)))
    .limit(1);
  return m ?? null;
}

export function registerMessagingRoutes(app: Express): void {
  // RTC ICE configuration (STUN + optional TURN env)
  app.get('/api/rtc/config', requireAuth, (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    const turnUrl = process.env['TURN_SERVER_URL'];
    if (turnUrl) {
      iceServers.push({
        urls: turnUrl,
        username: process.env['TURN_SERVER_USERNAME'] || undefined,
        credential: process.env['TURN_SERVER_CREDENTIAL'] || undefined,
      });
    }
    res.json({
      iceServers,
      hasTurn: Boolean(turnUrl),
      hasLiveKit: Boolean(process.env['LIVEKIT_URL']),
    });
  });

  // List user's conversations with latest message & unread count
  app.get('/api/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const memberships = await db
        .select({ member: conversationMembers, conv: conversations })
        .from(conversationMembers)
        .innerJoin(conversations, eq(conversationMembers.conversationId, conversations.id))
        .where(eq(conversationMembers.userId, me.id))
        .orderBy(desc(conversations.updatedAt));

      if (!memberships.length) {
        res.json({ conversations: [] });
        return;
      }

      const convIds = memberships.map((m) => m.conv.id);
      const [allMembers, allMessages] = await Promise.all([
        db
          .select({ member: conversationMembers, user: users })
          .from(conversationMembers)
          .innerJoin(users, eq(conversationMembers.userId, users.id))
          .where(inArray(conversationMembers.conversationId, convIds)),
        db
          .select()
          .from(messages)
          .where(inArray(messages.conversationId, convIds))
          .orderBy(desc(messages.createdAt)),
      ]);

      const now = new Date();
      const result = memberships.map(({ member, conv }) => {
        const members = allMembers
          .filter((m) => m.member.conversationId === conv.id)
          .map((m) => ({
            ...serializeUser(m.user, { viewerId: me.id }),
            memberRole: m.member.role,
          }));
        const peer = conv.type === 'direct' ? members.find((u) => u.id !== me.id) ?? null : null;
        const convMsgs = allMessages.filter(
          (msg) => msg.conversationId === conv.id && (!msg.expiresAt || msg.expiresAt > now),
        );
        const lastMessage = convMsgs[0] ?? null;
        const unreadCount = convMsgs.filter(
          (msg) => msg.senderId !== me.id && (!member.lastReadMessageId || msg.id > member.lastReadMessageId),
        ).length;

        return {
          ...conv,
          membership: {
            role: member.role,
            isPinned: member.isPinned,
            isMuted: member.isMuted,
            isArchived: member.isArchived,
            draftText: member.draftText,
            lastReadMessageId: member.lastReadMessageId,
          },
          members,
          peer,
          memberCount: members.length,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                senderId: lastMessage.senderId,
                body: lastMessage.deletedForEveryone ? 'Message deleted' : lastMessage.body,
                messageType: lastMessage.messageType,
                isEncrypted: lastMessage.isEncrypted,
                createdAt: lastMessage.createdAt,
              }
            : null,
          unreadCount,
        };
      });

      result.sort((a, b) => {
        if (a.membership.isPinned !== b.membership.isPinned) {
          return a.membership.isPinned ? -1 : 1;
        }
        const tA = new Date(a.lastMessage?.createdAt ?? a.updatedAt).getTime();
        const tB = new Date(b.lastMessage?.createdAt ?? b.updatedAt).getTime();
        return tB - tA;
      });

      res.json({ conversations: result });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Discover public groups & communities
  app.get('/api/groups/discover', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const rows = await db
        .select()
        .from(conversations)
        .where(
          and(
            inArray(conversations.type, ['group', 'community', 'announcement']),
            eq(conversations.isPublic, true),
          ),
        )
        .orderBy(desc(conversations.createdAt))
        .limit(40);
      const ids = rows.map((r) => r.id);
      const members = ids.length
        ? await db.select().from(conversationMembers).where(inArray(conversationMembers.conversationId, ids))
        : [];
      res.json({
        groups: rows.map((g) => {
          const gMembers = members.filter((m) => m.conversationId === g.id);
          return {
            ...g,
            memberCount: gMembers.length,
            isMember: gMembers.some((m) => m.userId === me.id),
          };
        }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Create or open a direct conversation
  app.post('/api/conversations/direct', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const targetUserId = Number(req.body?.userId);
      const isEncrypted = Boolean(req.body?.isEncrypted);
      if (!Number.isFinite(targetUserId) || targetUserId === me.id) {
        res.status(400).json({ error: 'Invalid recipient.' });
        return;
      }
      const blocked = await getBlockedUserIds(me.id);
      if (blocked.has(targetUserId)) {
        res.status(403).json({ error: 'Cannot message a blocked user.' });
        return;
      }

      // Check existing direct conversation
      const myConvs = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .innerJoin(conversations, eq(conversationMembers.conversationId, conversations.id))
        .where(and(eq(conversationMembers.userId, me.id), eq(conversations.type, 'direct')));

      if (myConvs.length) {
        const ids = myConvs.map((c) => c.conversationId);
        const match = await db
          .select({ conversationId: conversationMembers.conversationId })
          .from(conversationMembers)
          .where(and(inArray(conversationMembers.conversationId, ids), eq(conversationMembers.userId, targetUserId)))
          .limit(1);
        if (match.length) {
          const [conv] = await db.select().from(conversations).where(eq(conversations.id, match[0].conversationId));
          res.json({ conversation: conv });
          return;
        }
      }

      const [conv] = await db
        .insert(conversations)
        .values({
          type: 'direct',
          isEncrypted,
          createdById: me.id,
        })
        .returning();

      await db.insert(conversationMembers).values([
        { conversationId: conv.id, userId: me.id, role: 'owner' },
        { conversationId: conv.id, userId: targetUserId, role: 'member' },
      ]);

      emitToUsers([me.id, targetUserId], 'conversation:updated', { conversationId: conv.id });
      res.status(201).json({ conversation: conv });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Create group / announcement / community
  app.post('/api/conversations/group', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const title = String(req.body?.title ?? '').trim();
      const description = String(req.body?.description ?? '').trim().slice(0, 600);
      const type = ['group', 'announcement', 'community'].includes(req.body?.type) ? req.body.type : 'group';
      const isPublic = Boolean(req.body?.isPublic);
      const memberIds: number[] = Array.isArray(req.body?.memberIds)
        ? req.body.memberIds.map(Number).filter((n: number) => Number.isFinite(n) && n !== me.id)
        : [];

      if (title.length < 2) {
        res.status(400).json({ error: 'Group name must be at least 2 characters.' });
        return;
      }

      const [conv] = await db
        .insert(conversations)
        .values({
          type,
          title: title.slice(0, 120),
          description,
          isPublic,
          inviteCode: generateCode(8),
          createdById: me.id,
          avatarUrl: req.body?.avatarUrl || null,
        })
        .returning();

      const uniqueMembers = Array.from(new Set(memberIds));
      await db.insert(conversationMembers).values([
        { conversationId: conv.id, userId: me.id, role: 'owner' },
        ...uniqueMembers.map((uid) => ({ conversationId: conv.id, userId: uid, role: 'member' })),
      ]);

      for (const uid of uniqueMembers) {
        const notif = await createNotification({
          userId: uid,
          actorId: me.id,
          type: 'group_invite',
          title: `${me.fullName} added you to ${title}`,
          body: description.slice(0, 100),
          entityType: 'conversation',
          entityId: conv.id,
        });
        if (notif) emitToUser(uid, 'notification:new', notif);
      }

      emitToUsers([me.id, ...uniqueMembers], 'conversation:updated', { conversationId: conv.id });
      res.status(201).json({ conversation: conv });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Update conversation settings (title, description, encryption, disappearing timer)
  app.patch('/api/conversations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const membership = await ensureMember(id, me.id);
      if (!membership) {
        res.status(403).json({ error: 'Not a member of this conversation.' });
        return;
      }
      const [conv] = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      if (conv.type !== 'direct' && !['owner', 'admin'].includes(membership.role)) {
        res.status(403).json({ error: 'Only group admins can edit group settings.' });
        return;
      }
      const updates: Partial<typeof conversations.$inferInsert> = { updatedAt: new Date() };
      if (typeof req.body?.title === 'string') updates.title = req.body.title.trim().slice(0, 120);
      if (typeof req.body?.description === 'string') updates.description = req.body.description.trim().slice(0, 600);
      if (typeof req.body?.isEncrypted === 'boolean' && conv.type === 'direct') {
        updates.isEncrypted = req.body.isEncrypted;
      }
      if (req.body?.disappearAfterSeconds !== undefined) {
        const secs = req.body.disappearAfterSeconds === null ? null : Number(req.body.disappearAfterSeconds);
        updates.disappearAfterSeconds = secs && Number.isFinite(secs) && secs > 0 ? secs : null;
      }
      if (typeof req.body?.isPublic === 'boolean') updates.isPublic = req.body.isPublic;

      const [updated] = await db.update(conversations).set(updates).where(eq(conversations.id, id)).returning();
      const memberIds = await getMemberIds(id);
      emitToUsers(memberIds, 'conversation:updated', { conversationId: id });
      res.json({ conversation: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Member preferences (pin, mute, archive, draft)
  app.post('/api/conversations/:id/prefs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const updates: Partial<typeof conversationMembers.$inferInsert> = {};
      if (typeof req.body?.isPinned === 'boolean') updates.isPinned = req.body.isPinned;
      if (typeof req.body?.isMuted === 'boolean') updates.isMuted = req.body.isMuted;
      if (typeof req.body?.isArchived === 'boolean') updates.isArchived = req.body.isArchived;
      if (typeof req.body?.draftText === 'string') updates.draftText = req.body.draftText.slice(0, 2000);
      await db
        .update(conversationMembers)
        .set(updates)
        .where(and(eq(conversationMembers.conversationId, id), eq(conversationMembers.userId, me.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Join via invite code
  app.post('/api/conversations/join/:inviteCode', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const code = String(req.params.inviteCode ?? '').trim();
      const [conv] = await db.select().from(conversations).where(eq(conversations.inviteCode, code)).limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Invite link not found.' });
        return;
      }
      if (conv.inviteExpiresAt && conv.inviteExpiresAt < new Date()) {
        res.status(410).json({ error: 'This invite link has expired.' });
        return;
      }
      if (conv.inviteMaxUses && conv.inviteUses >= conv.inviteMaxUses) {
        res.status(410).json({ error: 'This invite link has reached its usage limit.' });
        return;
      }
      await db
        .insert(conversationMembers)
        .values({ conversationId: conv.id, userId: me.id, role: 'member' })
        .onConflictDoNothing();
      await db.update(conversations).set({ inviteUses: conv.inviteUses + 1 }).where(eq(conversations.id, conv.id));
      res.json({ conversation: conv });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/conversations/:id/rotate-invite', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const m = await ensureMember(id, req.currentUser!.id);
      if (!m || !['owner', 'admin'].includes(m.role)) {
        res.status(403).json({ error: 'Only admins can rotate invite links.' });
        return;
      }
      const newCode = generateCode(8);
      await db.update(conversations).set({ inviteCode: newCode }).where(eq(conversations.id, id));
      res.json({ inviteCode: newCode });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/conversations/:id/members', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const m = await ensureMember(id, req.currentUser!.id);
      if (!m || !['owner', 'admin', 'moderator'].includes(m.role)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const userId = Number(req.body?.userId);
      if (!Number.isFinite(userId)) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      await db
        .insert(conversationMembers)
        .values({ conversationId: id, userId, role: 'member' })
        .onConflictDoNothing();
      emitToUser(userId, 'conversation:updated', { conversationId: id });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/conversations/:id/members/:userId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const targetUserId = Number(req.params.userId);
      const m = await ensureMember(id, req.currentUser!.id);
      if (!m || !['owner', 'admin'].includes(m.role)) {
        res.status(403).json({ error: 'Only admins can change roles.' });
        return;
      }
      const role = ['admin', 'moderator', 'member'].includes(req.body?.role) ? req.body.role : 'member';
      await db
        .update(conversationMembers)
        .set({ role })
        .where(and(eq(conversationMembers.conversationId, id), eq(conversationMembers.userId, targetUserId)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/conversations/:id/leave', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, id), eq(conversationMembers.userId, req.currentUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // MESSAGES
  app.get('/api/conversations/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const convId = Number(req.params.id);
      const membership = await ensureMember(convId, me.id);
      if (!membership) {
        res.status(403).json({ error: 'You are not a member of this conversation.' });
        return;
      }

      const [hiddenRows, rawMsgs] = await Promise.all([
        db.select({ messageId: messageHidden.messageId }).from(messageHidden).where(eq(messageHidden.userId, me.id)),
        db
          .select({ message: messages, sender: users })
          .from(messages)
          .innerJoin(users, eq(messages.senderId, users.id))
          .where(eq(messages.conversationId, convId))
          .orderBy(asc(messages.createdAt))
          .limit(200),
      ]);

      const now = new Date();
      const hiddenSet = new Set(hiddenRows.map((h) => h.messageId));
      const visible = rawMsgs.filter(
        ({ message }) => !hiddenSet.has(message.id) && (!message.expiresAt || message.expiresAt > now),
      );
      const msgIds = visible.map((v) => v.message.id);

      const [attachments, reactions, receipts, stars] = msgIds.length
        ? await Promise.all([
            db.select().from(messageAttachments).where(inArray(messageAttachments.messageId, msgIds)),
            db.select().from(messageReactions).where(inArray(messageReactions.messageId, msgIds)),
            db.select().from(messageReceipts).where(inArray(messageReceipts.messageId, msgIds)),
            db
              .select({ messageId: messageStars.messageId })
              .from(messageStars)
              .where(and(eq(messageStars.userId, me.id), inArray(messageStars.messageId, msgIds))),
          ])
        : [[], [], [], []];

      const starSet = new Set(stars.map((s) => s.messageId));
      const enriched = visible.map(({ message, sender }) => {
        const msgReceipts = receipts.filter((r) => r.messageId === message.id && r.userId !== message.senderId);
        const deliveryStatus = msgReceipts.some((r) => r.status === 'read')
          ? 'read'
          : msgReceipts.some((r) => r.status === 'delivered')
            ? 'delivered'
            : 'sent';
        return {
          ...message,
          body: message.deletedForEveryone ? '' : message.body,
          sender: serializeUser(sender, { viewerId: me.id }),
          attachments: message.deletedForEveryone
            ? []
            : attachments
                .filter((a) => a.messageId === message.id)
                .map((a) => ({
                  ...a,
                  url: `/api/files/${encodeURIComponent(a.storedName)}`,
                })),
          reactions: reactions.filter((r) => r.messageId === message.id),
          deliveryStatus,
          isStarred: starSet.has(message.id),
        };
      });

      res.json({ messages: enriched });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/conversations/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const convId = Number(req.params.id);
      const membership = await ensureMember(convId, me.id);
      if (!membership) {
        res.status(403).json({ error: 'You are not a member of this conversation.' });
        return;
      }

      const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      if (conv.type === 'announcement' && !['owner', 'admin', 'moderator'].includes(membership.role)) {
        res.status(403).json({ error: 'Only admins can post in announcement-only groups.' });
        return;
      }

      const bodyText = String(req.body?.body ?? '').trim();
      const messageType = ['text', 'voice', 'image', 'video', 'document', 'system'].includes(req.body?.messageType)
        ? req.body.messageType
        : 'text';
      const isEncrypted = Boolean(req.body?.isEncrypted);
      const encryptionIv = typeof req.body?.encryptionIv === 'string' ? req.body.encryptionIv : null;
      const replyToMessageId = req.body?.replyToMessageId ? Number(req.body.replyToMessageId) : null;
      const attachmentsInput: Array<{
        storedName: string;
        fileName: string;
        mimeType: string;
        fileSize: number;
        durationSeconds?: number;
        waveformJson?: number[];
      }> = Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 6) : [];

      if (!bodyText && !attachmentsInput.length) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const expiresAt = conv.disappearAfterSeconds
        ? new Date(Date.now() + conv.disappearAfterSeconds * 1000)
        : null;

      const [created] = await db
        .insert(messages)
        .values({
          conversationId: convId,
          senderId: me.id,
          replyToMessageId: replyToMessageId && Number.isFinite(replyToMessageId) ? replyToMessageId : null,
          body: bodyText.slice(0, 10000),
          messageType,
          isEncrypted,
          encryptionIv,
          expiresAt,
        })
        .returning();

      const savedAttachments = [];
      for (const att of attachmentsInput) {
        const [row] = await db
          .insert(messageAttachments)
          .values({
            messageId: created.id,
            storedName: att.storedName,
            fileName: att.fileName.slice(0, 180),
            mimeType: att.mimeType,
            fileSize: Number(att.fileSize) || 0,
            durationSeconds: att.durationSeconds ? Math.round(Number(att.durationSeconds)) : null,
            waveformJson: Array.isArray(att.waveformJson) ? att.waveformJson.slice(0, 120) : null,
          })
          .returning();
        savedAttachments.push({ ...row, url: `/api/files/${encodeURIComponent(row.storedName)}` });
      }

      await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, convId));
      const memberIds = await getMemberIds(convId);

      // Delivery receipts + notifications for recipients
      for (const uid of memberIds) {
        if (uid === me.id) continue;
        await db
          .insert(messageReceipts)
          .values({ messageId: created.id, userId: uid, status: 'delivered' })
          .onConflictDoNothing();
        const notif = await createNotification({
          userId: uid,
          actorId: me.id,
          type: 'message',
          title: conv.type === 'direct' ? me.fullName : `${me.fullName} in ${conv.title ?? 'Group'}`,
          body: isEncrypted
            ? 'Encrypted message'
            : messageType === 'voice'
              ? 'Voice note'
              : bodyText.slice(0, 120) || 'Sent an attachment',
          entityType: 'conversation',
          entityId: convId,
        });
        if (notif) emitToUser(uid, 'notification:new', notif);
      }

      const payload = {
        ...created,
        sender: serializeUser(me, { includePrivate: true }),
        attachments: savedAttachments,
        reactions: [],
        deliveryStatus: 'delivered',
        isStarred: false,
      };
      emitToUsers(memberIds, 'message:new', payload);
      emitToUsers(memberIds, 'conversation:updated', { conversationId: convId });

      res.status(201).json({ message: payload });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/conversations/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const convId = Number(req.params.id);
      const lastMessageId = Number(req.body?.lastMessageId);
      if (!Number.isFinite(lastMessageId)) {
        res.json({ ok: true });
        return;
      }
      await db
        .update(conversationMembers)
        .set({ lastReadMessageId: lastMessageId })
        .where(and(eq(conversationMembers.conversationId, convId), eq(conversationMembers.userId, me.id)));

      const unreadMsgs = await db
        .select({ id: messages.id, senderId: messages.senderId })
        .from(messages)
        .where(and(eq(messages.conversationId, convId), ne(messages.senderId, me.id)));

      for (const m of unreadMsgs) {
        if (m.id <= lastMessageId) {
          await db
            .insert(messageReceipts)
            .values({ messageId: m.id, userId: me.id, status: 'read' })
            .onConflictDoUpdate({
              target: [messageReceipts.messageId, messageReceipts.userId],
              set: { status: 'read', updatedAt: new Date() },
            });
        }
      }
      const memberIds = await getMemberIds(convId);
      emitToUsers(memberIds, 'message:read', { conversationId: convId, userId: me.id, lastMessageId }, me.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/messages/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const [msg] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
      if (!msg || msg.senderId !== me.id) {
        res.status(403).json({ error: 'You can only edit your own messages.' });
        return;
      }
      const bodyText = String(req.body?.body ?? '').trim();
      if (!bodyText) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }
      const [updated] = await db
        .update(messages)
        .set({ body: bodyText.slice(0, 10000), isEdited: true, editedAt: new Date() })
        .where(eq(messages.id, id))
        .returning();
      const memberIds = await getMemberIds(msg.conversationId);
      emitToUsers(memberIds, 'message:updated', updated);
      res.json({ message: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/messages/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const scope = req.query.scope === 'everyone' ? 'everyone' : 'me';
      const [msg] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      if (scope === 'everyone') {
        if (msg.senderId !== me.id) {
          res.status(403).json({ error: 'Only the sender can delete for everyone.' });
          return;
        }
        const ageHours = (Date.now() - new Date(msg.createdAt).getTime()) / (1000 * 60 * 60);
        if (ageHours > 24) {
          res.status(400).json({ error: 'Messages older than 24 hours can only be deleted for yourself.' });
          return;
        }
        const [updated] = await db
          .update(messages)
          .set({ deletedForEveryone: true, deletedAt: new Date(), body: '' })
          .where(eq(messages.id, id))
          .returning();
        const memberIds = await getMemberIds(msg.conversationId);
        emitToUsers(memberIds, 'message:updated', updated);
      } else {
        await db.insert(messageHidden).values({ messageId: id, userId: me.id }).onConflictDoNothing();
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/messages/:id/react', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const messageId = Number(req.params.id);
      const emoji = String(req.body?.emoji ?? '👍').slice(0, 10);
      const [msg] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
      if (!msg) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const [existing] = await db
        .select()
        .from(messageReactions)
        .where(and(eq(messageReactions.messageId, messageId), eq(messageReactions.userId, me.id), eq(messageReactions.emoji, emoji)))
        .limit(1);
      if (existing) {
        await db.delete(messageReactions).where(eq(messageReactions.id, existing.id));
      } else {
        await db.insert(messageReactions).values({ messageId, userId: me.id, emoji });
      }
      const reactions = await db.select().from(messageReactions).where(eq(messageReactions.messageId, messageId));
      const memberIds = await getMemberIds(msg.conversationId);
      emitToUsers(memberIds, 'message:reactions', { conversationId: msg.conversationId, messageId, reactions });
      res.json({ reactions });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/messages/:id/pin', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [msg] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
      if (!msg || !(await ensureMember(msg.conversationId, req.currentUser!.id))) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      const [updated] = await db
        .update(messages)
        .set({ isPinned: !msg.isPinned })
        .where(eq(messages.id, id))
        .returning();
      const memberIds = await getMemberIds(msg.conversationId);
      emitToUsers(memberIds, 'message:updated', updated);
      res.json({ isPinned: updated.isPinned });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/messages/:id/star', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const messageId = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(messageStars)
        .where(and(eq(messageStars.messageId, messageId), eq(messageStars.userId, me.id)))
        .limit(1);
      if (existing) {
        await db.delete(messageStars).where(eq(messageStars.id, existing.id));
        res.json({ isStarred: false });
      } else {
        await db.insert(messageStars).values({ messageId, userId: me.id });
        res.json({ isStarred: true });
      }
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/messages/:id/forward', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const messageId = Number(req.params.id);
      const targetConversationId = Number(req.body?.conversationId);
      const [orig] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
      if (!orig || !(await ensureMember(targetConversationId, me.id))) {
        res.status(403).json({ error: 'Cannot forward to that conversation.' });
        return;
      }
      const [created] = await db
        .insert(messages)
        .values({
          conversationId: targetConversationId,
          senderId: me.id,
          forwardedFromId: orig.id,
          body: orig.body,
          messageType: orig.messageType,
        })
        .returning();
      const memberIds = await getMemberIds(targetConversationId);
      emitToUsers(memberIds, 'message:new', {
        ...created,
        sender: serializeUser(me, { includePrivate: true }),
        attachments: [],
        reactions: [],
        deliveryStatus: 'delivered',
        isStarred: false,
      });
      res.status(201).json({ message: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.get('/api/messages/search', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const q = String(req.query.q ?? '').trim();
      if (!q) {
        res.json({ results: [] });
        return;
      }
      const memberships = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, me.id));
      const ids = memberships.map((m) => m.conversationId);
      if (!ids.length) {
        res.json({ results: [] });
        return;
      }
      const rows = await db
        .select({ message: messages, sender: users, conv: conversations })
        .from(messages)
        .innerJoin(users, eq(messages.senderId, users.id))
        .innerJoin(conversations, eq(messages.conversationId, conversations.id))
        .where(
          and(
            inArray(messages.conversationId, ids),
            eq(messages.isEncrypted, false),
            eq(messages.deletedForEveryone, false),
            ilike(messages.body, `%${q}%`),
          ),
        )
        .orderBy(desc(messages.createdAt))
        .limit(30);
      res.json({
        results: rows.map((r) => ({
          id: r.message.id,
          conversationId: r.message.conversationId,
          conversationTitle: r.conv.title ?? r.sender.fullName,
          body: r.message.body,
          senderName: r.sender.fullName,
          createdAt: r.message.createdAt,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // CALLS (history + real-time WebRTC initiation)
  app.get('/api/calls', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const partRows = await db
        .select({ callId: callParticipants.callId })
        .from(callParticipants)
        .where(eq(callParticipants.userId, me.id));
      const callIds = partRows.map((p) => p.callId);

      const rows = callIds.length
        ? await db
            .select({ call: calls, caller: users })
            .from(calls)
            .innerJoin(users, eq(calls.callerId, users.id))
            .where(or(eq(calls.callerId, me.id), inArray(calls.id, callIds)))
            .orderBy(desc(calls.createdAt))
            .limit(50)
        : await db
            .select({ call: calls, caller: users })
            .from(calls)
            .innerJoin(users, eq(calls.callerId, users.id))
            .where(eq(calls.callerId, me.id))
            .orderBy(desc(calls.createdAt))
            .limit(50);

      const allIds = rows.map((r) => r.call.id);
      const participants = allIds.length
        ? await db
            .select({ p: callParticipants, u: users })
            .from(callParticipants)
            .innerJoin(users, eq(callParticipants.userId, users.id))
            .where(inArray(callParticipants.callId, allIds))
        : [];

      res.json({
        calls: rows.map(({ call, caller }) => ({
          ...call,
          caller: serializeUser(caller, { viewerId: me.id }),
          participants: participants
            .filter((p) => p.p.callId === call.id)
            .map((p) => ({
              status: p.p.status,
              user: serializeUser(p.u, { viewerId: me.id }),
            })),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/calls', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const callType = req.body?.callType === 'video' ? 'video' : 'audio';
      const conversationId = req.body?.conversationId ? Number(req.body.conversationId) : null;
      const targetUserIds: number[] = Array.isArray(req.body?.targetUserIds)
        ? req.body.targetUserIds.map(Number).filter((n: number) => Number.isFinite(n) && n !== me.id)
        : [];
      if (!targetUserIds.length) {
        res.status(400).json({ error: 'Select at least one person to call.' });
        return;
      }

      const [call] = await db
        .insert(calls)
        .values({
          conversationId,
          callerId: me.id,
          callType,
          isGroup: targetUserIds.length > 1,
          status: 'ringing',
        })
        .returning();

      await db.insert(callParticipants).values([
        { callId: call.id, userId: me.id, status: 'joined', joinedAt: new Date() },
        ...targetUserIds.map((uid) => ({ callId: call.id, userId: uid, status: 'invited' })),
      ]);

      for (const uid of targetUserIds) {
        emitToUser(uid, 'call:incoming', {
          callId: call.id,
          callType,
          isGroup: targetUserIds.length > 1,
          caller: serializeUser(me, { viewerId: uid }),
          conversationId,
        });
        const notif = await createNotification({
          userId: uid,
          actorId: me.id,
          type: 'call',
          title: `Incoming ${callType} call from ${me.fullName}`,
          entityType: 'call',
          entityId: call.id,
        });
        if (notif) emitToUser(uid, 'notification:new', notif);
      }

      res.status(201).json({ call });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/calls/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = ['active', 'ended', 'missed', 'rejected'].includes(req.body?.status) ? req.body.status : 'ended';
      const [existing] = await db.select().from(calls).where(eq(calls.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Call not found.' });
        return;
      }
      const updates: Partial<typeof calls.$inferInsert> = { status };
      if (status === 'active' && !existing.startedAt) updates.startedAt = new Date();
      if (['ended', 'missed', 'rejected'].includes(status)) {
        updates.endedAt = new Date();
        if (existing.startedAt) {
          updates.durationSeconds = Math.max(0, Math.round((Date.now() - existing.startedAt.getTime()) / 1000));
        }
      }
      const [updated] = await db.update(calls).set(updates).where(eq(calls.id, id)).returning();
      res.json({ call: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });
}
