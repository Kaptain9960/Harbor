import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  MessageSquare,
  Phone,
  Search,
  Share2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type { UserProfile } from '../../types/app.ts';
import { Avatar, EmptyState, Modal } from '../ui/Primitives.tsx';

export function ConnectionsView({
  me,
  mode,
  onMessageUser,
  onStartCall,
  onOpenProfile,
  onToast,
}: {
  me: UserProfile;
  mode: 'friends' | 'contacts';
  onMessageUser: (userId: number) => void;
  onStartCall: (user: UserProfile, callType: 'audio' | 'video') => void;
  onOpenProfile: (username: string) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [incoming, setIncoming] = useState<Array<{ id: number; createdAt: string; user: UserProfile }>>([]);
  const [outgoing, setOutgoing] = useState<Array<{ id: number; createdAt: string; user: UserProfile }>>([]);
  const [suggestions, setSuggestions] = useState<UserProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfile[] | null>(null);
  const [referrals, setReferrals] = useState<Array<{ id: number; fullName: string; username: string; createdAt: string }>>([]);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMatches, setImportMatches] = useState<UserProfile[] | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<Array<{ id: number; fullName: string; username: string; avatarUrl: string | null }>>([]);

  const inviteUrl = `${window.location.origin}/?invite=${me.inviteCode ?? ''}`;

  const loadAll = async () => {
    const [fRes, rRes, bRes] = await Promise.all([
      apiFetch<{
        friends: UserProfile[];
        incoming: Array<{ id: number; createdAt: string; user: UserProfile }>;
        outgoing: Array<{ id: number; createdAt: string; user: UserProfile }>;
        suggestions: UserProfile[];
      }>('/api/friends'),
      apiFetch<{ referrals: Array<{ id: number; fullName: string; username: string; createdAt: string }> }>('/api/referrals'),
      apiFetch<{ blocked: Array<{ id: number; fullName: string; username: string; avatarUrl: string | null }> }>('/api/blocks'),
    ]);
    setFriends(fRes.friends);
    setIncoming(fRes.incoming);
    setOutgoing(fRes.outgoing);
    setSuggestions(fRes.suggestions);
    setReferrals(rRes.referrals);
    setBlockedUsers(bRes.blocked);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const res = await apiFetch<{ users: UserProfile[] }>(`/api/users/search?q=${encodeURIComponent(searchQuery.trim())}`);
    setSearchResults(res.users);
  };

  const shareText = encodeURIComponent(`Join me on WeChat for messaging, calls, and communities: ${inviteUrl}`);

  const sendFriendReq = async (userId: number) => {
    try {
      await apiFetch('/api/friends/request', { method: 'POST', body: JSON.stringify({ userId }) });
      onToast('Friend request sent');
      loadAll();
      if (searchResults) handleSearch({ preventDefault: () => {} } as React.FormEvent);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Request failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">
            {mode === 'contacts' ? 'Contacts' : 'Friends & Connections'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Find people by name, username, email, or phone, and share your personal invitation link.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowImport(true)}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          Import contacts
        </button>
      </div>

      {/* Invite link card */}
      <section className="rounded-2xl bg-violet-50/60 dark:bg-violet-950/20 border border-violet-200/70 dark:border-violet-900 p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-violet-950 dark:text-violet-100 flex items-center gap-1.5">
              <Share2 className="w-4 h-4 text-violet-700 dark:text-violet-400" />
              Your unique invitation link
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              New signups from this link are tracked under your referrals ({referrals.length} joined).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(inviteUrl);
              onToast('Invitation link copied');
            }}
            className="px-3.5 py-2 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" /> Copy link
          </button>
        </div>
        <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#120E1D] border border-violet-200/60 dark:border-slate-800 text-xs font-mono truncate">
          {inviteUrl}
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { label: 'WhatsApp', href: `https://wa.me/?text=${shareText}` },
            { label: 'Telegram', href: `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${shareText}` },
            { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteUrl)}` },
            { label: 'Email', href: `mailto:?subject=Join%20me%20on%20WeChat&body=${shareText}` },
            { label: 'SMS', href: `sms:?body=${shareText}` },
          ].map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 hover:border-violet-500 text-slate-700 dark:text-slate-200 transition-colors"
            >
              Share via {link.label}
            </a>
          ))}
        </div>
      </section>

      {/* Search bar */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, @username, email, or phone..."
            className="w-full pl-10 pr-3 py-2.5 text-sm rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 outline-none focus:border-violet-600"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium hover:bg-violet-800">
          Search
        </button>
      </form>

      {searchResults && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Search results ({searchResults.length})</h3>
            <button type="button" onClick={() => setSearchResults(null)} className="text-xs text-slate-500 hover:underline">
              Clear
            </button>
          </div>
          {!searchResults.length ? (
            <p className="text-xs text-slate-500">No matching users found.</p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {searchResults.map((u) => (
                <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <button type="button" onClick={() => onOpenProfile(u.username)} className="flex items-center gap-3 min-w-0 text-left">
                    <Avatar name={u.fullName} src={u.avatarUrl} online={u.isOnline} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{u.fullName}</div>
                      <div className="text-xs text-slate-400 truncate">@{u.username}</div>
                    </div>
                  </button>
                  {u.isFriend ? (
                    <button
                      type="button"
                      onClick={() => onMessageUser(u.id)}
                      className="px-3 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-medium shrink-0"
                    >
                      Message
                    </button>
                  ) : u.outgoingRequestId ? (
                    <span className="text-xs text-slate-400 shrink-0">Pending</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => sendFriendReq(u.id)}
                      className="px-3 py-1.5 rounded-lg border border-violet-700 text-violet-700 dark:text-violet-400 text-xs font-medium shrink-0"
                    >
                      Add
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Incoming friend requests */}
      {incoming.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Pending requests ({incoming.length})</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {incoming.map((req) => (
              <div key={req.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={req.user.fullName} src={req.user.avatarUrl} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{req.user.fullName}</div>
                    <div className="text-xs text-slate-400">{formatRelativeTime(req.createdAt)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/friends/requests/${req.id}/respond`, {
                        method: 'POST',
                        body: JSON.stringify({ action: 'accept' }),
                      });
                      loadAll();
                      onToast('Friend request accepted');
                    }}
                    className="w-8 h-8 rounded-lg bg-violet-700 text-white flex items-center justify-center"
                    aria-label="Accept"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/friends/requests/${req.id}/respond`, {
                        method: 'POST',
                        body: JSON.stringify({ action: 'reject' }),
                      });
                      loadAll();
                    }}
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 flex items-center justify-center"
                    aria-label="Decline"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Friends list */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Friends ({friends.length})</h3>
        {!friends.length ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No friends connected yet"
            description="Search for people you know or share your unique invitation link above."
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {friends.map((u) => (
              <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 space-y-3">
                <button type="button" onClick={() => onOpenProfile(u.username)} className="flex items-center gap-3 text-left w-full">
                  <Avatar name={u.fullName} src={u.avatarUrl} online={u.isOnline} verified={u.isVerified} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{u.fullName}</div>
                    <div className="text-xs text-slate-400 truncate">
                      @{u.username} · {u.isOnline ? 'Online' : 'Offline'}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onMessageUser(u.id)}
                    className="flex-1 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-medium flex items-center justify-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(u, 'audio')}
                    aria-label="Audio call"
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(u, 'video')}
                    aria-label="Video call"
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
                  >
                    <Video className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/block/${u.id}`, { method: 'POST' });
                      loadAll();
                      onToast('User blocked');
                    }}
                    aria-label="Block user"
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 hover:text-red-500"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Suggestions */}
      {suggestions.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">People you may know</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {suggestions.map((u) => (
              <div key={u.id} className="p-4 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <button type="button" onClick={() => onOpenProfile(u.username)} className="flex items-center gap-3 min-w-0 text-left">
                  <Avatar name={u.fullName} src={u.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{u.fullName}</div>
                    <div className="text-xs text-slate-400 truncate">@{u.username}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => sendFriendReq(u.id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-violet-700 hover:text-white text-xs font-medium flex items-center gap-1 shrink-0 transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {outgoing.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Sent requests ({outgoing.length})</h3>
          <div className="space-y-2">
            {outgoing.map((req) => (
              <div key={req.id} className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-sm">
                <span>{req.user.fullName} (@{req.user.username})</span>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/friends/requests/${req.id}`, { method: 'DELETE' });
                    loadAll();
                  }}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {blockedUsers.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Blocked users ({blockedUsers.length})</h3>
          <div className="space-y-2">
            {blockedUsers.map((u) => (
              <div key={u.id} className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-sm">
                <span>{u.fullName} (@{u.username})</span>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/block/${u.id}`, { method: 'POST' });
                    loadAll();
                    onToast('User unblocked');
                  }}
                  className="text-xs text-violet-700 dark:text-violet-400 hover:underline"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal open={showImport} title="Import contacts" onClose={() => setShowImport(false)}>
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            With your permission, paste email addresses or phone numbers (one per line) to find friends already on WeChat. Nothing is saved to your contact list without your action.
          </p>
          <textarea
            rows={5}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'alice@example.com\n+1 555 0100'}
            className="w-full p-3 text-xs font-mono rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none"
          />
          <button
            type="button"
            onClick={async () => {
              const entries = importText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
              const res = await apiFetch<{ matches: UserProfile[] }>('/api/contacts/match', {
                method: 'POST',
                body: JSON.stringify({ entries }),
              });
              setImportMatches(res.matches);
            }}
            className="w-full py-2 rounded-xl bg-violet-700 text-white text-sm font-medium"
          >
            Find matches
          </button>
          {importMatches && (
            <div className="pt-2 space-y-2">
              {!importMatches.length ? (
                <p className="text-xs text-slate-500">No matches found yet. Share your invite link instead.</p>
              ) : (
                importMatches.map((m) => (
                  <div key={m.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#120E1D]">
                    <span>{m.fullName} (@{m.username})</span>
                    <button type="button" onClick={() => sendFriendReq(m.id)} className="text-violet-700 font-medium">
                      Add friend
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
