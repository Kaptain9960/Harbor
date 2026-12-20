import React, { useEffect, useState } from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Plus, Video } from 'lucide-react';
import { apiFetch, formatDuration, formatRelativeTime } from '../../lib/api.ts';
import type { CallRecord, UserProfile } from '../../types/app.ts';
import { Avatar, EmptyState, Modal } from '../ui/Primitives.tsx';

export function CallsView({
  me,
  onStartCall,
}: {
  me: UserProfile;
  onStartCall: (target: UserProfile, type: 'audio' | 'video') => void;
}) {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [people, setPeople] = useState<UserProfile[]>([]);
  const [showNew, setShowNew] = useState(false);

  const load = async () => {
    const res = await apiFetch<{ calls: CallRecord[] }>('/api/calls');
    setCalls(res.calls);
  };

  useEffect(() => {
    load();
  }, []);

  const openPicker = async () => {
    setShowNew(true);
    const res = await apiFetch<{ users: UserProfile[] }>('/api/users/search');
    setPeople(res.users);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Calls</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time peer-to-peer WebRTC audio and video calling with call history.
          </p>
        </div>
        <button
          type="button"
          onClick={openPicker}
          className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-violet-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Start call
        </button>
      </div>

      {!calls.length ? (
        <EmptyState
          icon={<Phone className="w-6 h-6" />}
          title="No call history yet"
          description="Place an audio or video call to any connected user directly from here or inside a chat."
          action={
            <button
              type="button"
              onClick={openPicker}
              className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium"
            >
              Start a call
            </button>
          }
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {calls.map((c) => {
            const isOutgoing = c.callerId === me.id;
            const other = isOutgoing
              ? c.participants.find((p) => p.user.id !== me.id)?.user ?? c.caller
              : c.caller;
            const isMissed = c.status === 'missed' || c.status === 'rejected';
            return (
              <div key={c.id} className="flex items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={other.fullName} src={other.avatarUrl} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{other.fullName}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 font-mono tabular-nums">
                      {isMissed ? (
                        <PhoneMissed className="w-3.5 h-3.5 text-red-500" />
                      ) : isOutgoing ? (
                        <PhoneOutgoing className="w-3.5 h-3.5 text-violet-600" />
                      ) : (
                        <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span className="capitalize">{c.status}</span>
                      <span>·</span>
                      <span>{formatDuration(c.durationSeconds)}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(c.createdAt)}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartCall(other, 'audio')}
                    aria-label="Audio call back"
                    className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(other, 'video')}
                    aria-label="Video call back"
                    className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={showNew} title="Start a call" onClose={() => setShowNew(false)}>
        <div className="space-y-2">
          {!people.length ? (
            <p className="text-xs text-slate-500">No other users available to call yet.</p>
          ) : (
            people.map((u) => (
              <div key={u.id} className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <div className="flex items-center gap-3">
                  <Avatar name={u.fullName} src={u.avatarUrl} size="sm" online={u.isOnline} />
                  <div>
                    <div className="text-sm font-medium">{u.fullName}</div>
                    <div className="text-xs text-slate-400">@{u.username}</div>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNew(false);
                      onStartCall(u, 'audio');
                    }}
                    className="w-8 h-8 rounded-lg bg-violet-700 text-white flex items-center justify-center"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNew(false);
                      onStartCall(u, 'video');
                    }}
                    className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
