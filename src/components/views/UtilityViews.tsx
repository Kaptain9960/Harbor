import React, { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Calendar,
  CheckCheck,
  Film,
  Hash,
  MessageSquare,
  Phone,
  Search,
  Store,
  Users,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type {
  EventItem,
  FeedPost,
  MarketplaceListing,
  NavSection,
  NotificationItem,
  PageItem,
  ReelItem,
  UserProfile,
} from '../../types/app.ts';
import { Avatar, ClayTilt, EmptyState, HERO_3D_URL, SafeImage } from '../ui/Primitives.tsx';

export function HomeOverviewView({
  me,
  onNavigate,
}: {
  me: UserProfile;
  onNavigate: (section: NavSection) => void;
}) {
  const [counts, setCounts] = useState({ unreadNotifs: 0, friends: 0, groups: 0 });
  useEffect(() => {
    Promise.all([
      apiFetch<{ unreadCount: number }>('/api/notifications').catch(() => ({ unreadCount: 0 })),
      apiFetch<{ friends: unknown[] }>('/api/friends').catch(() => ({ friends: [] })),
      apiFetch<{ conversations: Array<{ type: string }> }>('/api/conversations').catch(() => ({ conversations: [] })),
    ]).then(([n, f, c]) => {
      setCounts({
        unreadNotifs: n.unreadCount,
        friends: f.friends.length,
        groups: c.conversations.filter((x) => x.type !== 'direct').length,
      });
    });
  }, []);

  const shortcuts: Array<{ id: NavSection; title: string; desc: string; icon: React.ReactNode }> = [
    { id: 'messages', title: 'Messages', desc: 'Instant chat, voice notes, files & E2EE', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'feed', title: 'News Feed', desc: 'Share updates, react, and comment', icon: <Users className="w-5 h-5" /> },
    { id: 'calls', title: 'Calls', desc: 'Audio & video calls via WebRTC', icon: <Phone className="w-5 h-5" /> },
    { id: 'stories', title: 'Stories', desc: '24-hour visual moments & highlights', icon: <Bookmark className="w-5 h-5" /> },
    { id: 'reels', title: 'Reels & Videos', desc: 'Short vertical video stream', icon: <Film className="w-5 h-5" /> },
    { id: 'groups', title: 'Groups & Communities', desc: 'Channels, roles & invite links', icon: <Hash className="w-5 h-5" /> },
    { id: 'events', title: 'Events & Live', desc: 'Schedule gatherings and live rooms', icon: <Calendar className="w-5 h-5" /> },
    { id: 'marketplace', title: 'Marketplace', desc: 'Local listings & public pages', icon: <Store className="w-5 h-5" /> },
  ];

  return (
    <div className="space-y-6 pb-4">
      {/* Welcome 3D clay hero */}
      <section className="clay-panel relative overflow-hidden rounded-[30px] p-7 sm:p-10">
        <SafeImage
          src={HERO_3D_URL}
          alt="WeChat 3D workspace scene"
          className="absolute inset-0 w-full h-full object-cover opacity-80 dark:opacity-25 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#FAF6FE]/95 via-[#FAF6FE]/75 to-transparent dark:from-[#1B152A]/95 dark:via-[#1B152A]/75 dark:to-transparent pointer-events-none" />
        <div className="relative z-10 max-w-xl space-y-3">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#211734] dark:text-white [text-wrap:balance]">
            Welcome back, {me.fullName.split(' ')[0]}
          </h1>
          <p className="text-sm sm:text-base text-[#5E5078] dark:text-[#C5B8DD] leading-relaxed">
            Everything you need to message, call, share stories, organize communities, and keep up with friends is right here.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('messages')}
              className="clay-btn-purple px-5 py-2.5 rounded-full text-sm font-semibold"
            >
              Open Chats
            </button>
            <button
              type="button"
              onClick={() => onNavigate('feed')}
              className="clay-btn-soft px-5 py-2.5 rounded-full text-sm font-semibold"
            >
              View News Feed
            </button>
          </div>
        </div>
      </section>

      {/* Quick stats */}
      <section className="grid grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('friends')}
          className="clay-card clay-card-hover p-5 rounded-[24px] text-left"
        >
          <div className="text-xs font-medium text-[#7A6D92] dark:text-[#AFA2C8] mb-1">Friends</div>
          <div className="font-display text-2xl font-bold tabular-nums text-[#211734] dark:text-white">{counts.friends}</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('groups')}
          className="clay-card clay-card-hover p-5 rounded-[24px] text-left"
        >
          <div className="text-xs font-medium text-[#7A6D92] dark:text-[#AFA2C8] mb-1">Groups</div>
          <div className="font-display text-2xl font-bold tabular-nums text-[#211734] dark:text-white">{counts.groups}</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="clay-card clay-card-hover p-5 rounded-[24px] text-left"
        >
          <div className="text-xs font-medium text-[#7A6D92] dark:text-[#AFA2C8] mb-1">Unread alerts</div>
          <div className="font-display text-2xl font-bold tabular-nums text-[#7C1CFA] dark:text-violet-300">{counts.unreadNotifs}</div>
        </button>
      </section>

      {/* Shortcuts grid with subtle 3D tilt */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {shortcuts.map((item) => (
          <ClayTilt key={item.id} intensity={7}>
            <button
              type="button"
              onClick={() => onNavigate(item.id)}
              className="clay-card clay-card-hover w-full h-full p-5 rounded-[24px] text-left space-y-3"
            >
              <div className="w-11 h-11 rounded-2xl clay-btn-soft flex items-center justify-center">
                {item.icon}
              </div>
              <div>
                <div className="text-sm font-bold text-[#211734] dark:text-white">{item.title}</div>
                <p className="text-xs text-[#6E6186] dark:text-[#AFA2C8] mt-1 leading-relaxed">{item.desc}</p>
              </div>
            </button>
          </ClayTilt>
        ))}
      </section>
    </div>
  );
}

export function SavedItemsView() {
  const [data, setData] = useState<{ posts: FeedPost[]; reels: ReelItem[]; listings: MarketplaceListing[] }>({
    posts: [],
    reels: [],
    listings: [],
  });
  useEffect(() => {
    apiFetch<{ posts: FeedPost[]; reels: ReelItem[]; listings: MarketplaceListing[] }>('/api/saved').then(setData);
  }, []);
  const isEmpty = !data.posts.length && !data.reels.length && !data.listings.length;
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Saved Items</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">Posts, reels, and marketplace listings you bookmarked.</p>
      </div>
      {isEmpty ? (
        <EmptyState
          icon={<Bookmark className="w-6 h-6" />}
          title="Nothing saved yet"
          description="Use the bookmark icon on any post, reel, or listing to save it for later."
        />
      ) : (
        <div className="space-y-6">
          {data.posts.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Saved posts</h3>
              <div className="space-y-3">
                {data.posts.map((p) => (
                  <div key={p.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="text-xs text-slate-500">{p.author.fullName} · {formatRelativeTime(p.createdAt)}</div>
                    <p className="text-sm">{p.body}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
          {data.listings.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Saved listings</h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.listings.map((l) => (
                  <div key={l.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-sm">{l.title}</div>
                    <div className="font-mono text-xs text-violet-700 mt-1">${(l.priceCents / 100).toFixed(2)}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function NotificationsView({
  onChanged,
  onNavigate,
}: {
  onChanged: () => void;
  onNavigate: (section: NavSection) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const load = async () => {
    const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
    setItems(res.notifications);
    onChanged();
  };
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Notifications</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Real-time activity across messages, calls, posts, and requests.</p>
        </div>
        {items.some((i) => !i.isRead) && (
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/notifications/read-all', { method: 'POST' });
              load();
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark all read
          </button>
        )}
      </div>

      {!items.length ? (
        <EmptyState
          icon={<Bell className="w-6 h-6" />}
          title="All caught up"
          description="New messages, friend requests, reactions, and call alerts appear here instantly."
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={async () => {
                await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                load();
                if (n.entityType === 'conversation') onNavigate('messages');
                else if (n.entityType === 'friend_request') onNavigate('friends');
                else if (n.entityType === 'post') onNavigate('feed');
                else if (n.entityType === 'call') onNavigate('calls');
              }}
              className={`w-full flex items-start gap-3 p-4 text-left hover:bg-slate-50 dark:hover:bg-[#1B2633] transition-colors ${
                !n.isRead ? 'bg-violet-50/40 dark:bg-violet-950/20' : ''
              }`}
            >
              <Avatar name={n.actor?.fullName || 'WeChat'} src={n.actor?.avatarUrl} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium">{n.title}</div>
                {n.body && <div className="text-xs text-slate-500 mt-0.5 truncate">{n.body}</div>}
                <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">{formatRelativeTime(n.createdAt)}</div>
              </div>
              {!n.isRead && <span className="w-2 h-2 rounded-full bg-violet-600 mt-2 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function GlobalSearchView({
  initialQuery,
  onOpenProfile,
  onOpenConversation,
}: {
  initialQuery: string;
  onOpenProfile: (username: string) => void;
  onOpenConversation: (id: number) => void;
}) {
  const [q, setQ] = useState(initialQuery);
  const [res, setRes] = useState<{
    people: UserProfile[];
    groups: Array<{ id: number; title: string; type: string }>;
    posts: FeedPost[];
    events: EventItem[];
    marketplace: MarketplaceListing[];
    pages: PageItem[];
    messages: Array<{ id: number; conversationId: number; conversationTitle: string; body: string }>;
  } | null>(null);

  const runSearch = async (term: string) => {
    if (!term.trim()) return;
    const data = await apiFetch<NonNullable<typeof res>>(`/api/search?q=${encodeURIComponent(term.trim())}`);
    setRes(data);
  };

  useEffect(() => {
    setQ(initialQuery);
    if (initialQuery) runSearch(initialQuery);
  }, [initialQuery]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(q);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people, groups, posts, events, listings, pages, messages..."
            className="w-full pl-10 pr-3 py-2.5 text-sm rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 outline-none focus:border-violet-600"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium">
          Search
        </button>
      </form>

      {!res ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title="Search across WeChat"
          description="Type a name, username, topic, event, product, or phrase from your messages."
        />
      ) : (
        <div className="space-y-6">
          {res.people.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">People</h3>
              {res.people.map((u) => (
                <button key={u.id} type="button" onClick={() => onOpenProfile(u.username)} className="w-full flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-left">
                  <Avatar name={u.fullName} src={u.avatarUrl} size="sm" />
                  <div>
                    <div className="text-sm font-semibold">{u.fullName}</div>
                    <div className="text-xs text-slate-400">@{u.username}</div>
                  </div>
                </button>
              ))}
            </section>
          )}
          {res.groups.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Groups</h3>
              {res.groups.map((g) => (
                <button key={g.id} type="button" onClick={() => onOpenConversation(g.id)} className="w-full p-3 rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-left text-sm font-medium">
                  {g.title} · <span className="text-xs text-slate-400 capitalize">{g.type}</span>
                </button>
              ))}
            </section>
          )}
          {res.posts.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Posts</h3>
              {res.posts.map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-sm">
                  <div className="text-xs text-slate-400 mb-1">{p.author.fullName}</div>
                  <p>{p.body}</p>
                </div>
              ))}
            </section>
          )}
          {res.messages.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Messages</h3>
              {res.messages.map((m) => (
                <button key={m.id} type="button" onClick={() => onOpenConversation(m.conversationId)} className="w-full p-3 rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-left text-xs">
                  <div className="font-semibold text-violet-700 mb-0.5">{m.conversationTitle}</div>
                  <p className="truncate">{m.body}</p>
                </button>
              ))}
            </section>
          )}
          {!res.people.length && !res.groups.length && !res.posts.length && !res.messages.length && !res.events.length && !res.marketplace.length && !res.pages.length && (
            <p className="text-center text-sm text-slate-500 py-8">No results found for "{q}".</p>
          )}
        </div>
      )}
    </div>
  );
}
