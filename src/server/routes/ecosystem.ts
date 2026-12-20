import type { Express, Response } from 'express';
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  conversationMembers,
  conversations,
  eventRsvps,
  events,
  liveComments,
  liveStreams,
  marketplaceListings,
  messages,
  notifications,
  pageFollowers,
  pages,
  platformAnnouncements,
  posts,
  reports,
  savedItems,
  users,
} from '../../db/schema.ts';
import { formatError, safeUsername, sanitizeUrl } from '../../lib/security.ts';
import { requireAuth, serializeUser, type AuthRequest } from '../../middleware/auth.ts';
import { emitToStream } from '../realtime.ts';

export function registerEcosystemRoutes(app: Express): void {
  // NOTIFICATIONS
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const rows = await db
        .select({ notif: notifications, actor: users })
        .from(notifications)
        .leftJoin(users, eq(notifications.actorId, users.id))
        .where(eq(notifications.userId, me.id))
        .orderBy(desc(notifications.createdAt))
        .limit(80);
      res.json({
        notifications: rows.map((r) => ({
          ...r.notif,
          actor: r.actor ? serializeUser(r.actor, { viewerId: me.id }) : null,
        })),
        unreadCount: rows.filter((r) => !r.notif.isRead).length,
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, req.currentUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.currentUser!.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // GLOBAL SEARCH
  app.get('/api/search', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const q = String(req.query.q ?? '').trim();
      if (!q) {
        res.json({ people: [], groups: [], posts: [], events: [], marketplace: [], pages: [], messages: [] });
        return;
      }
      const pattern = `%${q}%`;
      const myConvs = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, me.id));
      const myConvIds = myConvs.map((c) => c.conversationId);

      const [peopleRows, groupRows, postRows, eventRows, marketRows, pageRows, messageRows] = await Promise.all([
        db
          .select()
          .from(users)
          .where(and(eq(users.isBanned, false), or(ilike(users.fullName, pattern), ilike(users.username, pattern), eq(users.phone, q))))
          .limit(12),
        db
          .select()
          .from(conversations)
          .where(and(eq(conversations.isPublic, true), or(ilike(conversations.title, pattern), ilike(conversations.description, pattern))))
          .limit(12),
        db
          .select({ post: posts, author: users })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(and(eq(posts.visibility, 'public'), ilike(posts.body, pattern)))
          .orderBy(desc(posts.createdAt))
          .limit(12),
        db
          .select()
          .from(events)
          .where(or(ilike(events.title, pattern), ilike(events.description, pattern), ilike(events.location, pattern)))
          .limit(12),
        db
          .select()
          .from(marketplaceListings)
          .where(and(eq(marketplaceListings.status, 'active'), or(ilike(marketplaceListings.title, pattern), ilike(marketplaceListings.description, pattern))))
          .limit(12),
        db
          .select()
          .from(pages)
          .where(or(ilike(pages.name, pattern), ilike(pages.handle, pattern), ilike(pages.category, pattern)))
          .limit(12),
        myConvIds.length
          ? db
              .select({ msg: messages, conv: conversations })
              .from(messages)
              .innerJoin(conversations, eq(messages.conversationId, conversations.id))
              .where(
                and(
                  inArray(messages.conversationId, myConvIds),
                  eq(messages.isEncrypted, false),
                  eq(messages.deletedForEveryone, false),
                  ilike(messages.body, pattern),
                ),
              )
              .limit(10)
          : [],
      ]);

      res.json({
        people: peopleRows.map((u) => serializeUser(u, { viewerId: me.id })),
        groups: groupRows,
        posts: postRows.map((r) => ({ ...r.post, author: serializeUser(r.author, { viewerId: me.id }) })),
        events: eventRows,
        marketplace: marketRows,
        pages: pageRows,
        messages: messageRows.map((r) => ({
          id: r.msg.id,
          conversationId: r.msg.conversationId,
          conversationTitle: r.conv.title ?? 'Direct message',
          body: r.msg.body,
          createdAt: r.msg.createdAt,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // EVENTS
  app.get('/api/events', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const rows = await db
        .select({ event: events, organizer: users })
        .from(events)
        .innerJoin(users, eq(events.organizerId, users.id))
        .orderBy(events.startsAt)
        .limit(50);
      const ids = rows.map((r) => r.event.id);
      const rsvps = ids.length
        ? await db.select().from(eventRsvps).where(inArray(eventRsvps.eventId, ids))
        : [];
      res.json({
        events: rows.map(({ event, organizer }) => {
          const eRsvps = rsvps.filter((v) => v.eventId === event.id);
          return {
            ...event,
            organizer: serializeUser(organizer, { viewerId: me.id }),
            goingCount: eRsvps.filter((v) => v.status === 'going').length,
            interestedCount: eRsvps.filter((v) => v.status === 'interested').length,
            myStatus: eRsvps.find((v) => v.userId === me.id)?.status ?? null,
          };
        }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/events', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const title = String(req.body?.title ?? '').trim();
      const startsAt = new Date(req.body?.startsAt ?? '');
      if (title.length < 3 || Number.isNaN(startsAt.getTime())) {
        res.status(400).json({ error: 'Provide a valid event title and start date.' });
        return;
      }
      const [created] = await db
        .insert(events)
        .values({
          organizerId: me.id,
          title: title.slice(0, 140),
          description: String(req.body?.description ?? '').trim().slice(0, 2000),
          coverUrl: sanitizeUrl(req.body?.coverUrl) ?? '/src/assets/images/community_banner_creative_1797800519704.jpg',
          location: String(req.body?.location ?? 'Online').trim().slice(0, 160),
          startsAt,
          isLiveEvent: Boolean(req.body?.isLiveEvent),
        })
        .returning();
      await db.insert(eventRsvps).values({ eventId: created.id, userId: me.id, status: 'going' });
      res.status(201).json({ event: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/events/:id/rsvp', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const eventId = Number(req.params.id);
      const status = ['going', 'interested', 'declined'].includes(req.body?.status) ? req.body.status : 'going';
      await db
        .insert(eventRsvps)
        .values({ eventId, userId: me.id, status })
        .onConflictDoUpdate({
          target: [eventRsvps.eventId, eventRsvps.userId],
          set: { status, updatedAt: new Date() },
        });
      res.json({ status });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.delete('/api/events/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(events).where(and(eq(events.id, id), eq(events.organizerId, req.currentUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // MARKETPLACE
  app.get('/api/marketplace', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const category = String(req.query.category ?? '').trim();
      const q = String(req.query.q ?? '').trim();

      const rows = await db
        .select({ listing: marketplaceListings, seller: users })
        .from(marketplaceListings)
        .innerJoin(users, eq(marketplaceListings.sellerId, users.id))
        .where(eq(marketplaceListings.status, 'active'))
        .orderBy(desc(marketplaceListings.createdAt))
        .limit(60);

      const savedRows = await db
        .select({ itemId: savedItems.itemId })
        .from(savedItems)
        .where(and(eq(savedItems.userId, me.id), eq(savedItems.itemType, 'listing')));
      const savedSet = new Set(savedRows.map((s) => s.itemId));

      const filtered = rows.filter(({ listing }) => {
        if (category && category !== 'All' && listing.category !== category) return false;
        if (q && !`${listing.title} ${listing.description} ${listing.location}`.toLowerCase().includes(q.toLowerCase())) {
          return false;
        }
        return true;
      });

      res.json({
        listings: filtered.map(({ listing, seller }) => ({
          ...listing,
          seller: serializeUser(seller, { viewerId: me.id }),
          isSaved: savedSet.has(listing.id),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/marketplace', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const title = String(req.body?.title ?? '').trim();
      const priceNum = Number(req.body?.price);
      if (title.length < 3 || !Number.isFinite(priceNum) || priceNum < 0) {
        res.status(400).json({ error: 'Provide a valid title and price.' });
        return;
      }
      const images: string[] = Array.isArray(req.body?.imagesJson)
        ? req.body.imagesJson.map((u: string) => sanitizeUrl(u)).filter(Boolean).slice(0, 5)
        : [];

      const [created] = await db
        .insert(marketplaceListings)
        .values({
          sellerId: me.id,
          title: title.slice(0, 140),
          description: String(req.body?.description ?? '').trim().slice(0, 2000),
          priceCents: Math.round(priceNum * 100),
          currency: String(req.body?.currency ?? 'USD').slice(0, 8),
          category: String(req.body?.category ?? 'General').slice(0, 48),
          location: String(req.body?.location ?? '').trim().slice(0, 120),
          imagesJson: images.length ? images : ['/src/assets/images/marketplace_showcase_desk_1797800519073.jpg'],
        })
        .returning();
      res.status(201).json({ listing: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.patch('/api/marketplace/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = ['active', 'sold', 'removed'].includes(req.body?.status) ? req.body.status : 'sold';
      await db
        .update(marketplaceListings)
        .set({ status })
        .where(and(eq(marketplaceListings.id, id), eq(marketplaceListings.sellerId, req.currentUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // PUBLIC PAGES
  app.get('/api/pages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const rows = await db
        .select({ page: pages, owner: users })
        .from(pages)
        .innerJoin(users, eq(pages.ownerId, users.id))
        .orderBy(desc(pages.createdAt));
      const ids = rows.map((r) => r.page.id);
      const follows = ids.length ? await db.select().from(pageFollowers).where(inArray(pageFollowers.pageId, ids)) : [];
      res.json({
        pages: rows.map(({ page, owner }) => {
          const pf = follows.filter((f) => f.pageId === page.id);
          return {
            ...page,
            owner: serializeUser(owner, { viewerId: me.id }),
            followersCount: pf.length,
            isFollowing: pf.some((f) => f.userId === me.id),
          };
        }),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/pages', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const name = String(req.body?.name ?? '').trim();
      const handle = safeUsername(String(req.body?.handle ?? name));
      if (name.length < 2 || handle.length < 3) {
        res.status(400).json({ error: 'Provide a valid page name and handle.' });
        return;
      }
      const [created] = await db
        .insert(pages)
        .values({
          ownerId: me.id,
          name: name.slice(0, 100),
          handle,
          category: String(req.body?.category ?? 'Community').slice(0, 48),
          description: String(req.body?.description ?? '').trim().slice(0, 800),
          coverUrl: '/src/assets/images/community_banner_creative_1797800519704.jpg',
        })
        .returning();
      res.status(201).json({ page: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/pages/:id/follow', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const pageId = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(pageFollowers)
        .where(and(eq(pageFollowers.pageId, pageId), eq(pageFollowers.userId, me.id)))
        .limit(1);
      if (existing) {
        await db.delete(pageFollowers).where(eq(pageFollowers.id, existing.id));
        res.json({ isFollowing: false });
      } else {
        await db.insert(pageFollowers).values({ pageId, userId: me.id });
        res.json({ isFollowing: true });
      }
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // LIVE STREAMS
  app.get('/api/streams', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({ stream: liveStreams, host: users })
        .from(liveStreams)
        .innerJoin(users, eq(liveStreams.hostId, users.id))
        .orderBy(desc(liveStreams.createdAt))
        .limit(30);
      res.json({
        streams: rows.map(({ stream, host }) => ({
          ...stream,
          host: serializeUser(host, { viewerId: req.currentUser!.id }),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/streams', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const me = req.currentUser!;
      const title = String(req.body?.title ?? '').trim();
      if (title.length < 3) {
        res.status(400).json({ error: 'Enter a title for your broadcast.' });
        return;
      }
      const scheduledFor = req.body?.scheduledFor ? new Date(req.body.scheduledFor) : null;
      const isScheduled = scheduledFor && !Number.isNaN(scheduledFor.getTime()) && scheduledFor > new Date();
      const [created] = await db
        .insert(liveStreams)
        .values({
          hostId: me.id,
          title: title.slice(0, 140),
          description: String(req.body?.description ?? '').trim().slice(0, 800),
          status: isScheduled ? 'scheduled' : 'live',
          scheduledFor: isScheduled ? scheduledFor : null,
          startedAt: isScheduled ? null : new Date(),
        })
        .returning();
      res.status(201).json({ stream: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/streams/:id/end', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [updated] = await db
        .update(liveStreams)
        .set({ status: 'ended', endedAt: new Date() })
        .where(and(eq(liveStreams.id, id), eq(liveStreams.hostId, req.currentUser!.id)))
        .returning();
      emitToStream(id, 'live:ended', { streamId: id });
      res.json({ stream: updated });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.get('/api/streams/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const streamId = Number(req.params.id);
      const rows = await db
        .select({ comment: liveComments, author: users })
        .from(liveComments)
        .innerJoin(users, eq(liveComments.authorId, users.id))
        .where(eq(liveComments.streamId, streamId))
        .orderBy(liveComments.createdAt)
        .limit(100);
      res.json({
        comments: rows.map((r) => ({ ...r.comment, author: serializeUser(r.author, { viewerId: req.currentUser!.id }) })),
      });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  app.post('/api/streams/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const streamId = Number(req.params.id);
      const bodyText = String(req.body?.body ?? '').trim();
      const reaction = req.body?.reaction ? String(req.body.reaction).slice(0, 8) : null;
      if (!bodyText && !reaction) {
        res.status(400).json({ error: 'Write a comment or send a reaction.' });
        return;
      }
      const [created] = await db
        .insert(liveComments)
        .values({ streamId, authorId: req.currentUser!.id, body: bodyText.slice(0, 500), reaction })
        .returning();
      const payload = { ...created, author: serializeUser(req.currentUser!, { includePrivate: true }) };
      emitToStream(streamId, 'live:comment', payload);
      res.status(201).json({ comment: payload });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // REPORTS
  app.post('/api/reports', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const targetType = String(req.body?.targetType ?? 'post');
      const targetId = Number(req.body?.targetId);
      const reason = String(req.body?.reason ?? '').trim();
      if (!Number.isFinite(targetId) || !reason) {
        res.status(400).json({ error: 'Please specify a reason for your report.' });
        return;
      }
      const [created] = await db
        .insert(reports)
        .values({
          reporterId: req.currentUser!.id,
          targetType: targetType.slice(0, 32),
          targetId,
          reason: reason.slice(0, 120),
          details: String(req.body?.details ?? '').trim().slice(0, 1000),
        })
        .returning();
      res.status(201).json({ report: created });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });

  // ACTIVE ANNOUNCEMENTS
  app.get('/api/announcements', requireAuth, async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(platformAnnouncements)
        .where(eq(platformAnnouncements.isActive, true))
        .orderBy(desc(platformAnnouncements.createdAt))
        .limit(5);
      res.json({ announcements: rows });
    } catch (err) {
      res.status(500).json({ error: formatError(err) });
    }
  });
}
