import React, { useEffect, useState } from 'react';
import { Hash, Plus, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Conversation } from '../../types/app.ts';
import { EmptyState, Modal } from '../ui/Primitives.tsx';

export function GroupsView({
  onOpenConversation,
  onToast,
}: {
  onOpenConversation: (id: number) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [myGroups, setMyGroups] = useState<Conversation[]>([]);
  const [discover, setDiscover] = useState<Array<Conversation & { isMember: boolean }>>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'group' | 'community' | 'announcement'>('community');
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState('');

  const load = async () => {
    const [cRes, dRes] = await Promise.all([
      apiFetch<{ conversations: Conversation[] }>('/api/conversations'),
      apiFetch<{ groups: Array<Conversation & { isMember: boolean }> }>('/api/groups/discover'),
    ]);
    setMyGroups(cRes.conversations.filter((c) => c.type !== 'direct'));
    setDiscover(dRes.groups);
  };

  useEffect(() => {
    load();
  }, []);

  const createGroup = async () => {
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations/group', {
        method: 'POST',
        body: JSON.stringify({ title, description, type, isPublic }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      await load();
      onOpenConversation(res.conversation.id);
      onToast('Community created');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create group', 'error');
    }
  };

  const joinByCode = async (code: string) => {
    if (!code.trim()) return;
    try {
      const res = await apiFetch<{ conversation: Conversation }>(`/api/conversations/join/${encodeURIComponent(code.trim())}`, {
        method: 'POST',
      });
      setJoinCode('');
      await load();
      onOpenConversation(res.conversation.id);
      onToast('Joined group');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Invite code not found', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Groups &amp; Communities</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Organize team chats, announcement channels, and public communities.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-violet-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> New group
        </button>
      </div>

      {/* Join with code */}
      <div className="flex gap-2 max-w-md">
        <input
          type="text"
          value={joinCode}
          onChange={(e) => setJoinCode(e.target.value)}
          placeholder="Enter group invite code..."
          className="flex-1 px-3.5 py-2 text-sm rounded-xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 outline-none"
        />
        <button
          type="button"
          onClick={() => joinByCode(joinCode)}
          className="px-4 py-2 rounded-xl border border-violet-700 text-violet-700 dark:text-violet-400 text-sm font-medium"
        >
          Join
        </button>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Your groups ({myGroups.length})</h3>
        {!myGroups.length ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="You haven't joined any groups yet"
            description="Create a group chat, announcement channel, or public community to collaborate."
            action={
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium"
              >
                Create first group
              </button>
            }
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {myGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenConversation(g.id)}
                className="p-5 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 text-left hover:border-violet-500 transition-colors space-y-2"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-xl bg-violet-700/10 dark:bg-violet-400/15 text-violet-700 dark:text-violet-300 flex items-center justify-center">
                    <Hash className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{g.title}</div>
                    <div className="text-xs text-slate-500 capitalize">
                      {g.type} · {g.memberCount} members
                    </div>
                  </div>
                </div>
                {g.description && <p className="text-xs text-slate-500 line-clamp-2">{g.description}</p>}
              </button>
            ))}
          </div>
        )}
      </section>

      {discover.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Discover public communities</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {discover.map((g) => (
              <div key={g.id} className="p-5 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 space-y-3">
                <div>
                  <div className="text-sm font-semibold">{g.title}</div>
                  <div className="text-xs text-slate-500 capitalize">{g.type} · {g.memberCount} members</div>
                </div>
                {g.description && <p className="text-xs text-slate-500 line-clamp-2">{g.description}</p>}
                {g.isMember ? (
                  <button
                    type="button"
                    onClick={() => onOpenConversation(g.id)}
                    className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium"
                  >
                    Open chat
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => g.inviteCode && joinByCode(g.inviteCode)}
                    className="w-full py-2 rounded-xl bg-violet-700 text-white text-xs font-medium hover:bg-violet-800"
                  >
                    Join community
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal open={showCreate} title="Create group or community" onClose={() => setShowCreate(false)}>
        <div className="space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Name"
            className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none"
          />
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'group' | 'community' | 'announcement')}
            className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700"
          >
            <option value="group">Private group chat</option>
            <option value="community">Community</option>
            <option value="announcement">Announcement-only channel</option>
          </select>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            Allow anyone to discover this group
          </label>
          <button
            type="button"
            disabled={title.trim().length < 2}
            onClick={createGroup}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium disabled:opacity-40"
          >
            Create
          </button>
        </div>
      </Modal>
    </div>
  );
}
