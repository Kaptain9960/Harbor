import type { Express, Response } from 'express';
import { and, desc, eq, gt, ilike, inArray, ne, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  blocks,
  comments,
  followers,
  friendRequests,
  friendships,
  marketplaceListings,
  postReactions,
  posts,
  reelComments,
  reelLikes,
  reels,
  savedItems,
  stories,
  storyViews,
  users,
  type MediaItem,
  type NotificationPreferences,
  type UserPrivacySettings,
} from '../../db/schema.ts';
import { formatError, safeUsername, sanitizeUrl } from '../../lib/security.ts';
import {
  createNotification,
  getBlockedUserIds,
  requireAuth,
  serializeUser,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { emitToUser } from '../realtime.ts';

async function getFriendIdSet(userId: number): Promise<Set<number>> {
  const rows = await db
    .select({ friendId: friendships.friendId })
    .from(friendships)
    .where(eq(friendships.userId, userId));
  return new Set(rows.map((r) => r.friendId));
}

export function registerSocialRoutes(app: Express): void {
  // Public invite code lookup
  app.get('/api/invite/:code', async (req, res) => {
    try {
      const code = String(req.params.code ?? '').trim().toLowerCase();
      const [inviter] = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          avatarUrl: users.avatarUrl,
          bio: users.bio,
        })
        .from(users)
        .where(eq(users.inviteCode, code))
        .limit(1);
      if (!inviter) {
        res.status(404).json({ error: 'Invitation link was not found.' });
        return;
      }
      res.json({ inviter });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Users invited by current user (referral tracking)
  app.get('/api/referrals', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const invited = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          username: users.username,
          avatarUrl: users.avatarUrl,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.invitedByUserId, req.currentUser!.id))
        .orderBy(desc(users.createdAt));
      res.json({ inviteCode: req.currentUser!.inviteCode, referrals: invited });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Update own profile, privacy, theme, notification preferences
  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const body = req.body ?? {};
      const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };

      if (typeof body.fullName === 'string' && body.fullName.trim().length >= 2) {
        updates.fullName = body.fullName.trim().slice(0, 100);
      }
      if (typeof body.username === 'string') {
        const cleaned = safeUsername(body.username);
        if (cleaned.length < 3) {
          res.status(400).json({ error: 'Username must be at least 3 characters.' });
          return;
        }
        if (cleaned !== me.username) {
          const exists = await db.select({ id: users.id }).from(users).where(eq(users.username, cleaned)).limit(1);
          if (exists.length) {
            res.status(409).json({ error: 'That username is already taken.' });
            return;
          }
          updates.username = cleaned;
        }
      }
      if (typeof body.bio === 'string') updates.bio = body.bio.slice(0, 500);
      if (typeof body.location === 'string') updates.location = body.location.slice(0, 120);
      if (typeof body.website === 'string') updates.website = sanitizeUrl(body.website) ?? '';
      if (typeof body.avatarUrl === 'string') updates.avatarUrl = sanitizeUrl(body.avatarUrl);
      if (typeof body.coverUrl === 'string') updates.coverUrl = sanitizeUrl(body.coverUrl);
      if (typeof body.phone === 'string') updates.phone = body.phone.trim() || null;
      if (typeof body.dateOfBirth === 'string') updates.dateOfBirth = body.dateOfBirth.trim() || null;
      if (typeof body.themePreference === 'string' && ['light', 'dark', 'system'].includes(body.themePreference)) {
        updates.themePreference = body.themePreference;
      }
      if (body.privacySettings && typeof body.privacySettings === 'object') {
        updates.privacySettings = {
          ...me.privacySettings,
          ...(body.privacySettings as Partial<UserPrivacySettings>),
        };
      }
      if (body.notificationPrefs && typeof body.notificationPrefs === 'object') {
        updates.notificationPrefs = {
          ...me.notificationPrefs,
          ...(body.notificationPrefs as Partial<NotificationPreferences>),
        };
      }

      const [updated] = await db.update(users).set(updates).where(eq(users.id, me.id)).returning();
      res.json({ user: serializeUser(updated, { includePrivate: true }) });
    } catch (err) {
      res.status(500).json({ error: formatError(err, 'Could not update profile.') });
    }
  });

  // Search people
  app.get('/api/users/search', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const me = req.currentUser!;
      const blocked = await getBlockedUserIds(me.id);
      const friendIds = await getFriendIdSet(me.id);

      const rows = q
        ? await db
            .select()
            .from(users)
            .where(
              and(
                ne(users.id, me.id),
                eq(users.isBanned, false),
                or(
                  ilike(users.fullName, `%${q}%`),
                  ilike(users.username, `%${q}%`),
                  ilike(users.email, q),
                  eq(users.phone, q),
                ),
              ),
            )
            .limit(30)
        : await db
            .select()
            .from(users)
            .where(and(ne(users.id, me.id), eq(users.isBanned, false)))
            .orderBy(desc(users.createdAt))
            .limit(30);

      const filtered = rows.filter((u) => {
        if (blocked.has(u.id)) return false;
        if (q && u.phone === q && !u.privacySettings.allowSearchByPhone && !friendIds.has(u.id)) {
          return false;
        }
        return true;
      });

      const pendingOut = await db
        .select({ receiverId: friendRequests.receiverId, id: friendRequests.id })
        .from(friendRequests)
        .where(and(eq(friendRequests.senderId, me.id), eq(friendRequests.status, 'pending')));
      const pendingIn = await db
        .select({ senderId: friendRequests.senderId, id: friendRequests.id })
        .from(friendRequests)
        .where(and(eq(friendRequests.receiverId, me.id), eq(friendRequests.status, 'pending')));
      const followingRows = await db
        .select({ followingId: followers.followingId })
        .from(followers)
        .where(eq(followers.followerId, me.id));

      const outMap = new Map(pendingOut.map((r) => [r.receiverId, r.id]));
      const inMap = new Map(pendingIn.map((r) => [r.senderId, r.id]));
      const followingSet = new Set(followingRows.map((r) => r.followingId));

      res.json({
        users: filtered.map((u) => ({
          ...serializeUser(u, { viewerId: me.id, isFriend: friendIds.has(u.id) }),
          isFriend: friendIds.has(u.id),
          isFollowing: followingSet.has(u.id),
          outgoingRequestId: outMap.get(u.id) ?? null,
          incomingRequestId: inMap.get(u.id) ?? null,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Contact matching (explicit permission import)
  app.post('/api/contacts/match', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const entries: string[] = Array.isArray(req.body?.entries) ? req.body.entries.slice(0, 200) : [];
      const cleaned = entries.map((e) => String(e).trim()).filter(Boolean);
      if (!cleaned.length) {
        res.json({ matches: [] });
        return;
      }
      const lowered = cleaned.map((e) => e.toLowerCase());
      const rows = await db
        .select()
        .from(users)
        .where(and(ne(users.id, me.id), or(inArray(users.email, lowered), inArray(users.phone, cleaned))));
      const friendIds = await getFriendIdSet(me.id);
      const blocked = await getBlockedUserIds(me.id);
      const matches = rows
        .filter((u) => !blocked.has(u.id) && (u.privacySettings.allowSearchByPhone || lowered.includes(u.email)))
        .map((u) => serializeUser(u, { viewerId: me.id, isFriend: friendIds.has(u.id) }));
      res.json({ matches });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // View user profile by username
  app.get('/api/users/:username', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const handle = String(req.params.username ?? '').toLowerCase();
      const [target] = await db.select().from(users).where(eq(users.username, handle)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const blocked = await getBlockedUserIds(me.id);
      if (blocked.has(target.id)) {
        res.status(403).json({ error: 'This profile is unavailable.' });
        return;
      }

      const [myFriends, theirFriends, followRow, allFollowers, allFollowing, reqOut, reqIn] = await Promise.all([
        db.select({ friendId: friendships.friendId }).from(friendships).where(eq(friendships.userId, me.id)),
        db.select({ friendId: friendships.friendId }).from(friendships).where(eq(friendships.userId, target.id)),
        db
          .select({ id: followers.id })
          .from(followers)
          .where(and(eq(followers.followerId, me.id), eq(followers.followingId, target.id)))
          .limit(1),
        db.select({ id: followers.id }).from(followers).where(eq(followers.followingId, target.id)),
        db.select({ id: followers.id }).from(followers).where(eq(followers.followerId, target.id)),
        db
          .select({ id: friendRequests.id })
          .from(friendRequests)
          .where(and(eq(friendRequests.senderId, me.id), eq(friendRequests.receiverId, target.id), eq(friendRequests.status, 'pending')))
          .limit(1),
        db
          .select({ id: friendRequests.id })
          .from(friendRequests)
          .where(and(eq(friendRequests.senderId, target.id), eq(friendRequests.receiverId, me.id), eq(friendRequests.status, 'pending')))
          .limit(1),
      ]);

      const myFriendSet = new Set(myFriends.map((r) => r.friendId));
      const isFriend = myFriendSet.has(target.id);
      const mutualCount = theirFriends.filter((r) => myFriendSet.has(r.friendId)).length;

      const userPosts = await db
        .select()
        .from(posts)
        .where(
          and(
            eq(posts.authorId, target.id),
            target.id === me.id
              ? undefined
              : isFriend
                ? inArray(posts.visibility, ['public', 'friends'])
                : eq(posts.visibility, 'public'),
          ),
        )
        .orderBy(desc(posts.createdAt))
        .limit(40);

      res.json({
        profile: serializeUser(target, { viewerId: me.id, isFriend }),
        stats: {
          friendsCount: theirFriends.length,
          followersCount: allFollowers.length,
          followingCount: allFollowing.length,
          mutualFriendsCount: mutualCount,
          postsCount: userPosts.length,
        },
        relationship: {
          isSelf: target.id === me.id,
          isFriend,
          isFollowing: followRow.length > 0,
          outgoingRequestId: reqOut[0]?.id ?? null,
          incomingRequestId: reqIn[0]?.id ?? null,
        },
        posts: userPosts,
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Friends overview (friends, incoming requests, outgoing requests, suggestions)
  app.get('/api/friends', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const blocked = await getBlockedUserIds(me.id);

      const [friendRows, incomingRows, outgoingRows, allUsers] = await Promise.all([
        db
          .select({ friend: users })
          .from(friendships)
          .innerJoin(users, eq(friendships.friendId, users.id))
          .where(eq(friendships.userId, me.id)),
        db
          .select({ request: friendRequests, sender: users })
          .from(friendRequests)
          .innerJoin(users, eq(friendRequests.senderId, users.id))
          .where(and(eq(friendRequests.receiverId, me.id), eq(friendRequests.status, 'pending')))
          .orderBy(desc(friendRequests.createdAt)),
        db
          .select({ request: friendRequests, receiver: users })
          .from(friendRequests)
          .innerJoin(users, eq(friendRequests.receiverId, users.id))
          .where(and(eq(friendRequests.senderId, me.id), eq(friendRequests.status, 'pending')))
          .orderBy(desc(friendRequests.createdAt)),
        db
          .select()
          .from(users)
          .where(and(ne(users.id, me.id), eq(users.isBanned, false)))
          .orderBy(desc(users.createdAt))
          .limit(20),
      ]);

      const friendIds = new Set(friendRows.map((r) => r.friend.id));
      const pendingIds = new Set([
        ...incomingRows.map((r) => r.sender.id),
        ...outgoingRows.map((r) => r.receiver.id),
      ]);

      const suggestions = allUsers
        .filter((u) => !friendIds.has(u.id) && !pendingIds.has(u.id) && !blocked.has(u.id))
        .map((u) => serializeUser(u, { viewerId: me.id }));

      res.json({
        friends: friendRows
          .filter((r) => !blocked.has(r.friend.id))
          .map((r) => serializeUser(r.friend, { viewerId: me.id, isFriend: true })),
        incoming: incomingRows.map((r) => ({
          id: r.request.id,
          createdAt: r.request.createdAt,
          user: serializeUser(r.sender, { viewerId: me.id }),
        })),
        outgoing: outgoingRows.map((r) => ({
          id: r.request.id,
          createdAt: r.request.createdAt,
          user: serializeUser(r.receiver, { viewerId: me.id }),
        })),
        suggestions,
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/friends/request', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const receiverId = Number(req.body?.userId);
      if (!Number.isFinite(receiverId) || receiverId === me.id) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const blocked = await getBlockedUserIds(me.id);
      if (blocked.has(receiverId)) {
        res.status(403).json({ error: 'Unable to send friend request to this user.' });
        return;
      }
      const existingFriend = await db
        .select()
        .from(friendships)
        .where(and(eq(friendships.userId, me.id), eq(friendships.friendId, receiverId)))
        .limit(1);
      if (existingFriend.length) {
        res.status(400).json({ error: 'You are already friends.' });
        return;
      }
      const existingReq = await db
        .select()
        .from(friendRequests)
        .where(
          and(
            eq(friendRequests.status, 'pending'),
            or(
              and(eq(friendRequests.senderId, me.id), eq(friendRequests.receiverId, receiverId)),
              and(eq(friendRequests.senderId, receiverId), eq(friendRequests.receiverId, me.id)),
            ),
          ),
        )
        .limit(1);
      if (existingReq.length) {
        res.status(400).json({ error: 'A friend request is already pending.' });
        return;
      }

      const [created] = await db
        .insert(friendRequests)
        .values({ senderId: me.id, receiverId, status: 'pending' })
        .returning();

      const notif = await createNotification({
        userId: receiverId,
        actorId: me.id,
        type: 'friend_request',
        title: `${me.fullName} sent you a friend request`,
        body: `@${me.username}`,
        entityType: 'friend_request',
        entityId: created.id,
      });
      if (notif) emitToUser(receiverId, 'notification:new', notif);
      emitToUser(receiverId, 'friends:updated', {});

      res.status(201).json({ request: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/friends/requests/:id/respond', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const action = req.body?.action === 'accept' ? 'accepted' : 'rejected';
      const [fr] = await db
        .select()
        .from(friendRequests)
        .where(and(eq(friendRequests.id, id), eq(friendRequests.receiverId, me.id), eq(friendRequests.status, 'pending')))
        .limit(1);
      if (!fr) {
        res.status(404).json({ error: 'Friend request not found.' });
        return;
      }

      await db.update(friendRequests).set({ status: action, updatedAt: new Date() }).where(eq(friendRequests.id, id));

      if (action === 'accepted') {
        await db
          .insert(friendships)
          .values([
            { userId: me.id, friendId: fr.senderId },
            { userId: fr.senderId, friendId: me.id },
          ])
          .onConflictDoNothing();
        const notif = await createNotification({
          userId: fr.senderId,
          actorId: me.id,
          type: 'friend_accepted',
          title: `${me.fullName} accepted your friend request`,
          body: 'You are now connected.',
          entityType: 'user',
          entityId: me.id,
        });
        if (notif) emitToUser(fr.senderId, 'notification:new', notif);
      }

      emitToUser(fr.senderId, 'friends:updated', {});
      res.json({ ok: true, status: action });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/friends/requests/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(friendRequests)
        .where(and(eq(friendRequests.id, id), eq(friendRequests.senderId, req.currentUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/friends/:friendId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const friendId = Number(req.params.friendId);
      await db
        .delete(friendships)
        .where(
          or(
            and(eq(friendships.userId, me.id), eq(friendships.friendId, friendId)),
            and(eq(friendships.userId, friendId), eq(friendships.friendId, me.id)),
          ),
        );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Follow / Unfollow
  app.post('/api/follow/:userId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const targetId = Number(req.params.userId);
      if (!Number.isFinite(targetId) || targetId === me.id) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const existing = await db
        .select()
        .from(followers)
        .where(and(eq(followers.followerId, me.id), eq(followers.followingId, targetId)))
        .limit(1);
      if (existing.length) {
        await db.delete(followers).where(eq(followers.id, existing[0].id));
        res.json({ isFollowing: false });
      } else {
        await db.insert(followers).values({ followerId: me.id, followingId: targetId }).onConflictDoNothing();
        const notif = await createNotification({
          userId: targetId,
          actorId: me.id,
          type: 'follow',
          title: `${me.fullName} started following you`,
          entityType: 'user',
          entityId: me.id,
        });
        if (notif) emitToUser(targetId, 'notification:new', notif);
        res.json({ isFollowing: true });
      }
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Block / Unblock
  app.get('/api/blocks', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({ user: users, blockedAt: blocks.createdAt })
        .from(blocks)
        .innerJoin(users, eq(blocks.blockedId, users.id))
        .where(eq(blocks.blockerId, req.currentUser!.id));
      res.json({
        blocked: rows.map((r) => ({
          id: r.user.id,
          fullName: r.user.fullName,
          username: r.user.username,
          avatarUrl: r.user.avatarUrl,
          blockedAt: r.blockedAt,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/block/:userId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const targetId = Number(req.params.userId);
      if (!Number.isFinite(targetId) || targetId === me.id) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const existing = await db
        .select()
        .from(blocks)
        .where(and(eq(blocks.blockerId, me.id), eq(blocks.blockedId, targetId)))
        .limit(1);
      if (existing.length) {
        await db.delete(blocks).where(eq(blocks.id, existing[0].id));
        res.json({ blocked: false });
      } else {
        await db.insert(blocks).values({ blockerId: me.id, blockedId: targetId }).onConflictDoNothing();
        await db
          .delete(friendships)
          .where(
            or(
              and(eq(friendships.userId, me.id), eq(friendships.friendId, targetId)),
              and(eq(friendships.userId, targetId), eq(friendships.friendId, me.id)),
            ),
          );
        res.json({ blocked: true });
      }
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // NEWS FEED
  app.get('/api/feed', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const mode = req.query.mode === 'recommended' ? 'recommended' : 'chronological';
      const groupIdParam = req.query.groupId ? Number(req.query.groupId) : null;
      const blocked = await getBlockedUserIds(me.id);
      const friendIds = await getFriendIdSet(me.id);

      const postRows = await db
        .select({ post: posts, author: users })
        .from(posts)
        .innerJoin(users, eq(posts.authorId, users.id))
        .where(groupIdParam ? eq(posts.groupId, groupIdParam) : undefined)
        .orderBy(desc(posts.createdAt))
        .limit(60);

      const visible = postRows.filter(({ post, author }) => {
        if (blocked.has(author.id)) return false;
        if (post.authorId === me.id) return true;
        if (post.visibility === 'public') return true;
        if (post.visibility === 'friends') return friendIds.has(post.authorId);
        return false;
      });

      const postIds = visible.map((r) => r.post.id);
      const [reactions, commentRows, savedRows] = postIds.length
        ? await Promise.all([
            db.select().from(postReactions).where(inArray(postReactions.postId, postIds)),
            db.select({ postId: comments.postId }).from(comments).where(inArray(comments.postId, postIds)),
            db
              .select({ itemId: savedItems.itemId })
              .from(savedItems)
              .where(and(eq(savedItems.userId, me.id), eq(savedItems.itemType, 'post'), inArray(savedItems.itemId, postIds))),
          ])
        : [[], [], []];

      const savedSet = new Set(savedRows.map((r) => r.itemId));
      const reactionByPost = new Map<number, { counts: Record<string, number>; total: number; myReaction: string | null }>();
      for (const r of reactions) {
        let entry = reactionByPost.get(r.postId);
        if (!entry) {
          entry = { counts: {}, total: 0, myReaction: null };
          reactionByPost.set(r.postId, entry);
        }
        entry.counts[r.reaction] = (entry.counts[r.reaction] ?? 0) + 1;
        entry.total += 1;
        if (r.userId === me.id) entry.myReaction = r.reaction;
      }

      const commentCounts = new Map<number, number>();
      for (const c of commentRows) {
        commentCounts.set(c.postId, (commentCounts.get(c.postId) ?? 0) + 1);
      }

      let enriched = visible.map(({ post, author }) => {
        const react = reactionByPost.get(post.id) ?? { counts: {}, total: 0, myReaction: null };
        return {
          ...post,
          author: serializeUser(author, { viewerId: me.id, isFriend: friendIds.has(author.id) }),
          reactionCounts: react.counts,
          reactionTotal: react.total,
          myReaction: react.myReaction,
          commentCount: commentCounts.get(post.id) ?? 0,
          isSaved: savedSet.has(post.id),
        };
      });

      if (mode === 'recommended') {
        enriched = enriched.sort((a, b) => {
          const scoreA = a.reactionTotal * 2 + a.commentCount * 3 + (friendIds.has(a.authorId) ? 5 : 0);
          const scoreB = b.reactionTotal * 2 + b.commentCount * 3 + (friendIds.has(b.authorId) ? 5 : 0);
          return scoreB - scoreA;
        });
      }

      res.json({ posts: enriched });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/posts', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const bodyText = String(req.body?.body ?? '').trim();
      const mediaJson: MediaItem[] = Array.isArray(req.body?.mediaJson) ? req.body.mediaJson.slice(0, 6) : [];
      const linkUrl = sanitizeUrl(req.body?.linkUrl);
      const location = typeof req.body?.location === 'string' ? req.body.location.trim().slice(0, 120) : null;
      const visibility = ['public', 'friends', 'private'].includes(req.body?.visibility) ? req.body.visibility : 'public';
      const groupId = req.body?.groupId ? Number(req.body.groupId) : null;

      if (!bodyText && !mediaJson.length && !linkUrl) {
        res.status(400).json({ error: 'Write something or attach media to publish.' });
        return;
      }

      const [created] = await db
        .insert(posts)
        .values({
          authorId: me.id,
          groupId: groupId && Number.isFinite(groupId) ? groupId : null,
          body: bodyText.slice(0, 5000),
          mediaJson,
          linkUrl,
          location,
          visibility,
        })
        .returning();

      res.status(201).json({
        post: {
          ...created,
          author: serializeUser(me, { includePrivate: true }),
          reactionCounts: {},
          reactionTotal: 0,
          myReaction: null,
          commentCount: 0,
          isSaved: false,
        },
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/posts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const [existing] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
      if (!existing || existing.authorId !== me.id) {
        res.status(403).json({ error: 'You can only edit your own posts.' });
        return;
      }
      const [updated] = await db
        .update(posts)
        .set({
          body: String(req.body?.body ?? existing.body).trim().slice(0, 5000),
          visibility: ['public', 'friends', 'private'].includes(req.body?.visibility)
            ? req.body.visibility
            : existing.visibility,
          isEdited: true,
          updatedAt: new Date(),
        })
        .where(eq(posts.id, id))
        .returning();
      res.json({ post: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/posts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const id = Number(req.params.id);
      const [existing] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      if (existing.authorId !== me.id && !['admin', 'super_admin', 'moderator'].includes(me.role)) {
        res.status(403).json({ error: 'You cannot delete this post.' });
        return;
      }
      await db.delete(posts).where(eq(posts.id, id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/posts/:id/react', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const postId = Number(req.params.id);
      const reaction = String(req.body?.reaction ?? 'like');
      const allowed = ['like', 'love', 'care', 'haha', 'wow', 'sad', 'angry'];
      if (!allowed.includes(reaction)) {
        res.status(400).json({ error: 'Invalid reaction.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(postReactions)
        .where(and(eq(postReactions.postId, postId), eq(postReactions.userId, me.id)))
        .limit(1);

      let myReaction: string | null = reaction;
      if (existing && existing.reaction === reaction) {
        await db.delete(postReactions).where(eq(postReactions.id, existing.id));
        myReaction = null;
      } else if (existing) {
        await db.update(postReactions).set({ reaction }).where(eq(postReactions.id, existing.id));
      } else {
        await db.insert(postReactions).values({ postId, userId: me.id, reaction });
        const [post] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, postId)).limit(1);
        if (post) {
          const notif = await createNotification({
            userId: post.authorId,
            actorId: me.id,
            type: 'post_reaction',
            title: `${me.fullName} reacted (${reaction}) to your post`,
            entityType: 'post',
            entityId: postId,
          });
          if (notif) emitToUser(post.authorId, 'notification:new', notif);
        }
      }

      const all = await db.select().from(postReactions).where(eq(postReactions.postId, postId));
      const counts: Record<string, number> = {};
      for (const r of all) counts[r.reaction] = (counts[r.reaction] ?? 0) + 1;
      res.json({ myReaction, reactionCounts: counts, reactionTotal: all.length });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/posts/:id/repost', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const originalId = Number(req.params.id);
      const [original] = await db.select().from(posts).where(eq(posts.id, originalId)).limit(1);
      if (!original) {
        res.status(404).json({ error: 'Original post not found.' });
        return;
      }
      const note = String(req.body?.note ?? '').trim();
      const [created] = await db
        .insert(posts)
        .values({
          authorId: me.id,
          body: note ? `${note}\n\n${original.body}` : original.body,
          mediaJson: original.mediaJson,
          linkUrl: original.linkUrl,
          visibility: 'public',
          isRepost: true,
          originalPostId: original.id,
        })
        .returning();
      res.status(201).json({ post: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.get('/api/posts/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const postId = Number(req.params.id);
      const rows = await db
        .select({ comment: comments, author: users })
        .from(comments)
        .innerJoin(users, eq(comments.authorId, users.id))
        .where(eq(comments.postId, postId))
        .orderBy(comments.createdAt);
      res.json({
        comments: rows.map((r) => ({
          ...r.comment,
          author: serializeUser(r.author, { viewerId: req.currentUser!.id }),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/posts/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const postId = Number(req.params.id);
      const bodyText = String(req.body?.body ?? '').trim();
      const parentCommentId = req.body?.parentCommentId ? Number(req.body.parentCommentId) : null;
      if (!bodyText) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }
      const [created] = await db
        .insert(comments)
        .values({ postId, authorId: me.id, parentCommentId, body: bodyText.slice(0, 2000) })
        .returning();

      const [post] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, postId)).limit(1);
      if (post) {
        const notif = await createNotification({
          userId: post.authorId,
          actorId: me.id,
          type: 'comment',
          title: `${me.fullName} commented on your post`,
          body: bodyText.slice(0, 140),
          entityType: 'post',
          entityId: postId,
        });
        if (notif) emitToUser(post.authorId, 'notification:new', notif);
      }

      res.status(201).json({
        comment: { ...created, author: serializeUser(me, { includePrivate: true }) },
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // Saved items
  app.post('/api/save', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const itemType = String(req.body?.itemType ?? 'post');
      const itemId = Number(req.body?.itemId);
      if (!['post', 'reel', 'listing'].includes(itemType) || !Number.isFinite(itemId)) {
        res.status(400).json({ error: 'Invalid item.' });
        return;
      }
      const [existing] = await db
        .select()
        .from(savedItems)
        .where(and(eq(savedItems.userId, me.id), eq(savedItems.itemType, itemType), eq(savedItems.itemId, itemId)))
        .limit(1);
      if (existing) {
        await db.delete(savedItems).where(eq(savedItems.id, existing.id));
        res.json({ isSaved: false });
      } else {
        await db.insert(savedItems).values({ userId: me.id, itemType, itemId });
        res.json({ isSaved: true });
      }
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.get('/api/saved', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const rows = await db
        .select()
        .from(savedItems)
        .where(eq(savedItems.userId, me.id))
        .orderBy(desc(savedItems.createdAt));

      const postIds = rows.filter((r) => r.itemType === 'post').map((r) => r.itemId);
      const reelIds = rows.filter((r) => r.itemType === 'reel').map((r) => r.itemId);
      const listingIds = rows.filter((r) => r.itemType === 'listing').map((r) => r.itemId);

      const [savedPosts, savedReels, savedListings] = await Promise.all([
        postIds.length
          ? db.select({ post: posts, author: users }).from(posts).innerJoin(users, eq(posts.authorId, users.id)).where(inArray(posts.id, postIds))
          : [],
        reelIds.length
          ? db.select({ reel: reels, creator: users }).from(reels).innerJoin(users, eq(reels.creatorId, users.id)).where(inArray(reels.id, reelIds))
          : [],
        listingIds.length
          ? db.select({ listing: marketplaceListings, seller: users }).from(marketplaceListings).innerJoin(users, eq(marketplaceListings.sellerId, users.id)).where(inArray(marketplaceListings.id, listingIds))
          : [],
      ]);

      res.json({
        posts: savedPosts.map((r) => ({ ...r.post, author: serializeUser(r.author, { viewerId: me.id }) })),
        reels: savedReels.map((r) => ({ ...r.reel, creator: serializeUser(r.creator, { viewerId: me.id }) })),
        listings: savedListings.map((r) => ({ ...r.listing, seller: serializeUser(r.seller, { viewerId: me.id }) })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // STORIES (24-hour expiring + highlights)
  app.get('/api/stories', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const friendIds = await getFriendIdSet(me.id);
      const blocked = await getBlockedUserIds(me.id);
      const now = new Date();

      const rows = await db
        .select({ story: stories, author: users })
        .from(stories)
        .innerJoin(users, eq(stories.authorId, users.id))
        .where(or(gt(stories.expiresAt, now), eq(stories.isHighlight, true)))
        .orderBy(desc(stories.createdAt));

      const visible = rows.filter(({ story, author }) => {
        if (blocked.has(author.id)) return false;
        if (story.authorId === me.id) return true;
        return story.privacy === 'public' || friendIds.has(story.authorId);
      });

      const storyIds = visible.map((r) => r.story.id);
      const views = storyIds.length
        ? await db
            .select({ view: storyViews, viewer: users })
            .from(storyViews)
            .innerJoin(users, eq(storyViews.viewerId, users.id))
            .where(inArray(storyViews.storyId, storyIds))
        : [];

      const viewMap = new Map<number, Array<{ viewerId: number; fullName: string; reaction: string | null; viewedAt: Date }>>();
      for (const v of views) {
        const list = viewMap.get(v.view.storyId) ?? [];
        list.push({
          viewerId: v.viewer.id,
          fullName: v.viewer.fullName,
          reaction: v.view.reaction,
          viewedAt: v.view.viewedAt,
        });
        viewMap.set(v.view.storyId, list);
      }

      res.json({
        stories: visible.map(({ story, author }) => {
          const viewers = viewMap.get(story.id) ?? [];
          return {
            ...story,
            author: serializeUser(author, { viewerId: me.id, isFriend: friendIds.has(author.id) }),
            viewerCount: viewers.length,
            viewedByMe: viewers.some((v) => v.viewerId === me.id),
            viewers: story.authorId === me.id ? viewers : [],
          };
        }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/stories', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const mediaType = ['image', 'video', 'text'].includes(req.body?.mediaType) ? req.body.mediaType : 'text';
      const mediaUrl = sanitizeUrl(req.body?.mediaUrl);
      const textContent = String(req.body?.textContent ?? '').trim().slice(0, 600);
      const bgGradient = String(req.body?.bgGradient ?? 'from-teal-700 to-slate-900').slice(0, 80);
      const privacy = req.body?.privacy === 'friends' ? 'friends' : 'public';
      if (mediaType === 'text' && !textContent) {
        res.status(400).json({ error: 'Write a message for your story.' });
        return;
      }
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const [created] = await db
        .insert(stories)
        .values({ authorId: me.id, mediaType, mediaUrl, textContent, bgGradient, privacy, expiresAt })
        .returning();
      res.status(201).json({ story: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/stories/:id/view', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const storyId = Number(req.params.id);
      await db
        .insert(storyViews)
        .values({ storyId, viewerId: req.currentUser!.id })
        .onConflictDoNothing();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/stories/:id/react', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const storyId = Number(req.params.id);
      const reaction = String(req.body?.reaction ?? '❤️').slice(0, 8);
      await db
        .insert(storyViews)
        .values({ storyId, viewerId: me.id, reaction })
        .onConflictDoUpdate({
          target: [storyViews.storyId, storyViews.viewerId],
          set: { reaction, viewedAt: new Date() },
        });
      const [story] = await db.select({ authorId: stories.authorId }).from(stories).where(eq(stories.id, storyId)).limit(1);
      if (story) {
        const notif = await createNotification({
          userId: story.authorId,
          actorId: me.id,
          type: 'story_reaction',
          title: `${me.fullName} reacted ${reaction} to your story`,
          entityType: 'story',
          entityId: storyId,
        });
        if (notif) emitToUser(story.authorId, 'notification:new', notif);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/stories/:id/highlight', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [story] = await db.select().from(stories).where(eq(stories.id, id)).limit(1);
      if (!story || story.authorId !== req.currentUser!.id) {
        res.status(403).json({ error: 'Only the story owner can update highlights.' });
        return;
      }
      const [updated] = await db
        .update(stories)
        .set({ isHighlight: !story.isHighlight })
        .where(eq(stories.id, id))
        .returning();
      res.json({ isHighlight: updated.isHighlight });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/stories/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(stories).where(and(eq(stories.id, id), eq(stories.authorId, req.currentUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // REELS / SHORT VIDEOS
  app.get('/api/reels', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const rows = await db
        .select({ reel: reels, creator: users })
        .from(reels)
        .innerJoin(users, eq(reels.creatorId, users.id))
        .orderBy(desc(reels.createdAt))
        .limit(40);
      const ids = rows.map((r) => r.reel.id);
      const [likes, commentsRows, savedRows] = ids.length
        ? await Promise.all([
            db.select().from(reelLikes).where(inArray(reelLikes.reelId, ids)),
            db.select({ reelId: reelComments.reelId }).from(reelComments).where(inArray(reelComments.reelId, ids)),
            db
              .select({ itemId: savedItems.itemId })
              .from(savedItems)
              .where(and(eq(savedItems.userId, me.id), eq(savedItems.itemType, 'reel'), inArray(savedItems.itemId, ids))),
          ])
        : [[], [], []];
      const savedSet = new Set(savedRows.map((r) => r.itemId));

      res.json({
        reels: rows.map(({ reel, creator }) => {
          const rLikes = likes.filter((l) => l.reelId === reel.id);
          return {
            ...reel,
            creator: serializeUser(creator, { viewerId: me.id }),
            likesCount: rLikes.length,
            likedByMe: rLikes.some((l) => l.userId === me.id),
            commentsCount: commentsRows.filter((c) => c.reelId === reel.id).length,
            isSaved: savedSet.has(reel.id),
          };
        }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/reels', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const videoUrl = sanitizeUrl(req.body?.videoUrl);
      if (!videoUrl) {
        res.status(400).json({ error: 'Upload a video or provide a valid video URL.' });
        return;
      }
      const [created] = await db
        .insert(reels)
        .values({
          creatorId: me.id,
          videoUrl,
          caption: String(req.body?.caption ?? '').trim().slice(0, 1000),
          hashtags: String(req.body?.hashtags ?? '').trim().slice(0, 300),
        })
        .returning();
      res.status(201).json({ reel: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/reels/:id/like', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const reelId = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(reelLikes)
        .where(and(eq(reelLikes.reelId, reelId), eq(reelLikes.userId, me.id)))
        .limit(1);
      if (existing) {
        await db.delete(reelLikes).where(eq(reelLikes.id, existing.id));
        res.json({ liked: false });
      } else {
        await db.insert(reelLikes).values({ reelId, userId: me.id });
        res.json({ liked: true });
      }
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/reels/:id/view', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const reelId = Number(req.params.id);
      const [row] = await db.select({ viewsCount: reels.viewsCount }).from(reels).where(eq(reels.id, reelId)).limit(1);
      if (row) {
        await db.update(reels).set({ viewsCount: row.viewsCount + 1 }).where(eq(reels.id, reelId));
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.get('/api/reels/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const reelId = Number(req.params.id);
      const rows = await db
        .select({ comment: reelComments, author: users })
        .from(reelComments)
        .innerJoin(users, eq(reelComments.authorId, users.id))
        .where(eq(reelComments.reelId, reelId))
        .orderBy(reelComments.createdAt);
      res.json({
        comments: rows.map((r) => ({ ...r.comment, author: serializeUser(r.author, { viewerId: req.currentUser!.id }) })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/reels/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const reelId = Number(req.params.id);
      const bodyText = String(req.body?.body ?? '').trim();
      if (!bodyText) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }
      const [created] = await db
        .insert(reelComments)
        .values({ reelId, authorId: req.currentUser!.id, body: bodyText.slice(0, 1000) })
        .returning();
      res.status(201).json({ comment: { ...created, author: serializeUser(req.currentUser!, { includePrivate: true }) } });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });
}
