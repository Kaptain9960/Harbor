import React, { useEffect, useState } from 'react';
import { Calendar, MapPin, Plus, Radio, Send, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { harborSocket } from '../../lib/ws.ts';
import type { EventItem, LiveStreamItem, UserProfile } from '../../types/app.ts';
import { Avatar, EmptyState, Modal, SafeImage } from '../ui/Primitives.tsx';

export function EventsLiveView({
  me,
  onToast,
}: {
  me: UserProfile;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [streams, setStreams] = useState<LiveStreamItem[]>([]);
  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [showCreateStream, setShowCreateStream] = useState(false);
  const [activeStream, setActiveStream] = useState<LiveStreamItem | null>(null);
  const [liveComments, setLiveComments] = useState<Array<{ id: number; body: string; reaction: string | null; author: UserProfile }>>([]);
  const [liveCommentText, setLiveCommentText] = useState('');

  // Form states
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evLocation, setEvLocation] = useState('Online');
  const [evStarts, setEvStarts] = useState('');
  const [stTitle, setStTitle] = useState('');
  const [stDesc, setStDesc] = useState('');
  const [stSchedule, setStSchedule] = useState('');

  const load = async () => {
    const [eRes, sRes] = await Promise.all([
      apiFetch<{ events: EventItem[] }>('/api/events'),
      apiFetch<{ streams: LiveStreamItem[] }>('/api/streams'),
    ]);
    setEvents(eRes.events);
    setStreams(sRes.streams);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!activeStream) return;
    harborSocket.send('live:join', { streamId: activeStream.id });
    apiFetch<{ comments: Array<{ id: number; body: string; reaction: string | null; author: UserProfile }> }>(
      `/api/streams/${activeStream.id}/comments`,
    ).then((r) => setLiveComments(r.comments));

    const offComment = harborSocket.on('live:comment', (raw) => {
      const c = raw as { id: number; streamId?: number; body: string; reaction: string | null; author: UserProfile };
      if (c.streamId === activeStream.id) {
        setLiveComments((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]));
      }
    });
    const offViewers = harborSocket.on('live:viewers', (raw) => {
      const d = raw as { streamId: number; viewerCount: number };
      if (d.streamId === activeStream.id) {
        setActiveStream((prev) => (prev ? { ...prev, viewerCount: d.viewerCount } : prev));
      }
    });
    return () => {
      harborSocket.send('live:leave', { streamId: activeStream.id });
      offComment();
      offViewers();
    };
  }, [activeStream?.id]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Events &amp; Live Streams</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Schedule community gatherings, RSVP, and host real-time live broadcasts.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowCreateStream(true)}
            className="px-4 py-2 rounded-xl border border-violet-700 text-violet-700 dark:text-violet-400 text-sm font-medium flex items-center gap-1.5"
          >
            <Radio className="w-4 h-4" /> Go live
          </button>
          <button
            type="button"
            onClick={() => setShowCreateEvent(true)}
            className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-violet-800"
          >
            <Plus className="w-4 h-4" /> Create event
          </button>
        </div>
      </div>

      {/* Live streams */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Live broadcasts ({streams.length})</h3>
        {!streams.length ? (
          <EmptyState
            icon={<Radio className="w-6 h-6" />}
            title="No live broadcasts yet"
            description="Start a live session with real-time comments and reactions, or schedule one for later."
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {streams.map((s) => (
              <div key={s.id} className="p-5 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold uppercase tracking-wide ${s.status === 'live' ? 'text-red-600' : 'text-slate-500'}`}>
                    {s.status}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">{s.viewerCount} viewers</span>
                </div>
                <div className="font-semibold text-sm">{s.title}</div>
                {s.description && <p className="text-xs text-slate-500 line-clamp-2">{s.description}</p>}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs text-slate-500">by {s.host.fullName}</span>
                  <button
                    type="button"
                    onClick={() => setActiveStream(s)}
                    className="px-3 py-1 rounded-lg bg-violet-700 text-white text-xs font-medium"
                  >
                    Open room
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Events */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Upcoming events ({events.length})</h3>
        {!events.length ? (
          <EmptyState
            icon={<Calendar className="w-6 h-6" />}
            title="No events scheduled"
            description="Create an online or in-person gathering and let members RSVP."
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {events.map((ev) => (
              <article key={ev.id} className="rounded-2xl overflow-hidden bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex flex-col">
                <SafeImage
                  src={ev.coverUrl || '/src/assets/images/community_banner_creative_1797800519704.jpg'}
                  alt={ev.title}
                  className="w-full h-40 object-cover"
                />
                <div className="p-5 space-y-3 flex-1 flex flex-col">
                  <div className="text-xs text-violet-700 dark:text-violet-400 font-medium font-mono tabular-nums">
                    {new Date(ev.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                  </div>
                  <h4 className="font-display text-base font-bold">{ev.title}</h4>
                  {ev.description && <p className="text-xs text-slate-500 line-clamp-2">{ev.description}</p>}
                  <div className="text-xs text-slate-500 flex items-center gap-3">
                    <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {ev.location}</span>
                    <span className="flex items-center gap-1 font-mono tabular-nums"><Users className="w-3.5 h-3.5" /> {ev.goingCount} going</span>
                  </div>
                  <div className="flex gap-2 pt-3 mt-auto border-t border-slate-100 dark:border-slate-800">
                    {(['going', 'interested', 'declined'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/events/${ev.id}/rsvp`, {
                            method: 'POST',
                            body: JSON.stringify({ status }),
                          });
                          load();
                          onToast(`RSVP set to ${status}`);
                        }}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors ${
                          ev.myStatus === status
                            ? 'bg-violet-700 text-white border-violet-700'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Create Event Modal */}
      <Modal open={showCreateEvent} title="Create event" onClose={() => setShowCreateEvent(false)}>
        <div className="space-y-3">
          <input type="text" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Event title" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <textarea rows={3} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Description" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="text" value={evLocation} onChange={(e) => setEvLocation(e.target.value)} placeholder="Location or meeting URL" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="datetime-local" value={evStarts} onChange={(e) => setEvStarts(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/events', {
                method: 'POST',
                body: JSON.stringify({ title: evTitle, description: evDesc, location: evLocation, startsAt: evStarts }),
              });
              setShowCreateEvent(false);
              setEvTitle('');
              setEvDesc('');
              load();
              onToast('Event created');
            }}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium"
          >
            Publish event
          </button>
        </div>
      </Modal>

      {/* Go Live Modal */}
      <Modal open={showCreateStream} title="Start or schedule live broadcast" onClose={() => setShowCreateStream(false)}>
        <div className="space-y-3">
          <input type="text" value={stTitle} onChange={(e) => setStTitle(e.target.value)} placeholder="Broadcast title" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <textarea rows={2} value={stDesc} onChange={(e) => setStDesc(e.target.value)} placeholder="What are you streaming?" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <div>
            <label className="block text-xs text-slate-500 mb-1">Optional schedule (leave blank to go live now)</label>
            <input type="datetime-local" value={stSchedule} onChange={(e) => setStSchedule(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await apiFetch<{ stream: LiveStreamItem }>('/api/streams', {
                method: 'POST',
                body: JSON.stringify({ title: stTitle, description: stDesc, scheduledFor: stSchedule || undefined }),
              });
              setShowCreateStream(false);
              setStTitle('');
              setStDesc('');
              load();
              if (res.stream.status === 'live') setActiveStream({ ...res.stream, host: me });
              onToast('Broadcast created');
            }}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium"
          >
            {stSchedule ? 'Schedule broadcast' : 'Start live room'}
          </button>
        </div>
      </Modal>

      {/* Active Live Room Modal */}
      {activeStream && (
        <Modal open={true} title={activeStream.title} onClose={() => setActiveStream(null)} maxWidth="max-w-2xl">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Hosted by {activeStream.host.fullName}</span>
              <span className="font-mono tabular-nums">{activeStream.viewerCount} viewers in room</span>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2 p-3 rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-800">
              {!liveComments.length ? (
                <p className="text-xs text-slate-400 text-center py-6">No live comments yet.</p>
              ) : (
                liveComments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2 text-xs">
                    <Avatar name={c.author.fullName} src={c.author.avatarUrl} size="xs" />
                    <div>
                      <span className="font-semibold mr-1.5">{c.author.fullName}</span>
                      <span>{c.reaction ? `${c.reaction} ` : ''}{c.body}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center gap-2">
              {['👏', '❤️', '🔥'].map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() =>
                    apiFetch(`/api/streams/${activeStream.id}/comments`, {
                      method: 'POST',
                      body: JSON.stringify({ reaction: em }),
                    })
                  }
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {em}
                </button>
              ))}
              <input
                type="text"
                value={liveCommentText}
                onChange={(e) => setLiveCommentText(e.target.value)}
                placeholder="Send a live comment..."
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-slate-100 dark:bg-[#120E1D] outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!liveCommentText.trim()) return;
                  await apiFetch(`/api/streams/${activeStream.id}/comments`, {
                    method: 'POST',
                    body: JSON.stringify({ body: liveCommentText }),
                  });
                  setLiveCommentText('');
                }}
                className="w-9 h-9 rounded-lg bg-violet-700 text-white flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            {activeStream.hostId === me.id && activeStream.status === 'live' && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/streams/${activeStream.id}/end`, { method: 'POST' });
                  setActiveStream(null);
                  load();
                  onToast('Broadcast ended');
                }}
                className="w-full py-2 rounded-xl border border-red-200 dark:border-red-900 text-red-600 text-xs font-medium"
              >
                End live broadcast
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
