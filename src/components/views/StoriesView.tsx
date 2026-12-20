import React, { useEffect, useRef, useState } from 'react';
import { Eye, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, formatRelativeTime, uploadFiles } from '../../lib/api.ts';
import type { StoryItem, UserProfile } from '../../types/app.ts';
import { Avatar, EmptyState, Modal, SafeImage } from '../ui/Primitives.tsx';

const GRADIENTS = [
  'from-violet-700 to-slate-900',
  'from-slate-800 to-sky-900',
  'from-emerald-700 to-violet-950',
  'from-amber-700 to-stone-900',
];

export function StoriesView({
  me,
  onToast,
}: {
  me: UserProfile;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [active, setActive] = useState<StoryItem | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [mediaType, setMediaType] = useState<'text' | 'image' | 'video'>('text');
  const [textContent, setTextContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [bgGradient, setBgGradient] = useState(GRADIENTS[0]);
  const [privacy, setPrivacy] = useState<'public' | 'friends'>('public');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    const res = await apiFetch<{ stories: StoryItem[] }>('/api/stories');
    setStories(res.stories);
  };

  useEffect(() => {
    load();
  }, []);

  const openStory = async (s: StoryItem) => {
    setActive(s);
    await apiFetch(`/api/stories/${s.id}/view`, { method: 'POST' }).catch(() => {});
  };

  const createStory = async () => {
    try {
      await apiFetch('/api/stories', {
        method: 'POST',
        body: JSON.stringify({ mediaType, textContent, mediaUrl, bgGradient, privacy }),
      });
      setShowCreate(false);
      setTextContent('');
      setMediaUrl('');
      load();
      onToast('Story published (expires in 24 hours)');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish story', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Stories</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Share updates that expire after 24 hours or pin them to highlights.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create story
        </button>
      </div>

      {!stories.length ? (
        <EmptyState
          icon={<Star className="w-6 h-6" />}
          title="No active stories"
          description="Share a photo, short video, or quick note with your friends."
          action={
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium"
            >
              Post first story
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {stories.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => openStory(s)}
              className={`relative aspect-[9/14] rounded-2xl overflow-hidden text-left p-3.5 flex flex-col justify-between bg-gradient-to-br ${s.bgGradient} text-white shadow-sm hover:scale-[1.01] transition-transform`}
            >
              {s.mediaUrl && s.mediaType === 'image' && (
                <SafeImage src={s.mediaUrl} alt={s.author.fullName} className="absolute inset-0 w-full h-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />
              <div className="relative z-10 flex items-center justify-between">
                <Avatar name={s.author.fullName} src={s.author.avatarUrl} size="sm" />
                {s.isHighlight && <Star className="w-4 h-4 fill-amber-400 text-amber-400" />}
              </div>
              <div className="relative z-10 space-y-1">
                {s.mediaType === 'text' && (
                  <p className="text-xs font-medium line-clamp-4 leading-snug mb-2">{s.textContent}</p>
                )}
                <div className="text-xs font-semibold truncate">{s.author.fullName}</div>
                <div className="text-[11px] text-white/75">
                  {formatRelativeTime(s.createdAt)} · {s.viewerCount} views
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Viewer Modal */}
      {active && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <div className={`relative w-full max-w-sm aspect-[9/16] max-h-[88vh] rounded-3xl overflow-hidden bg-gradient-to-br ${active.bgGradient} text-white flex flex-col justify-between p-5`}>
            {active.mediaUrl && active.mediaType === 'image' && (
              <SafeImage src={active.mediaUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
            )}
            {active.mediaUrl && active.mediaType === 'video' && (
              <video src={active.mediaUrl} autoPlay controls className="absolute inset-0 w-full h-full object-cover" />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75 pointer-events-none" />

            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Avatar name={active.author.fullName} src={active.author.avatarUrl} size="sm" />
                <div>
                  <div className="text-sm font-semibold">{active.author.fullName}</div>
                  <div className="text-[11px] text-white/75">{formatRelativeTime(active.createdAt)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActive(null)}
                className="w-8 h-8 rounded-full bg-black/40 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {active.mediaType === 'text' && (
              <div className="relative z-10 text-center font-display text-2xl font-bold leading-snug px-3">
                {active.textContent}
              </div>
            )}

            <div className="relative z-10 space-y-3">
              {active.authorId === me.id ? (
                <div className="flex items-center justify-between text-xs bg-black/40 rounded-xl px-3 py-2">
                  <span className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5" /> {active.viewerCount} views
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/stories/${active.id}/highlight`, { method: 'POST' });
                        load();
                        onToast('Highlight updated');
                      }}
                      className="flex items-center gap-1 hover:text-amber-300"
                    >
                      <Star className="w-3.5 h-3.5" /> Highlight
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/stories/${active.id}`, { method: 'DELETE' });
                        setActive(null);
                        load();
                        onToast('Story deleted');
                      }}
                      className="text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  {['❤️', '👍', '😂', '😮', '🔥'].map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/stories/${active.id}/react`, {
                          method: 'POST',
                          body: JSON.stringify({ reaction: emoji }),
                        });
                        onToast(`Sent ${emoji} reaction`);
                      }}
                      className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-lg flex items-center justify-center"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Story Modal */}
      <Modal open={showCreate} title="Create story" onClose={() => setShowCreate(false)}>
        <div className="space-y-4">
          <div className="flex gap-2">
            {(['text', 'image', 'video'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setMediaType(t)}
                className={`flex-1 py-2 rounded-xl text-xs font-medium capitalize border ${
                  mediaType === t ? 'bg-violet-700 text-white border-violet-700' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {mediaType === 'text' ? (
            <>
              <textarea
                rows={4}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder="Write a story update..."
                className="w-full p-3 rounded-xl text-sm bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none"
              />
              <div className="flex gap-2">
                {GRADIENTS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setBgGradient(g)}
                    className={`w-10 h-10 rounded-xl bg-gradient-to-br ${g} ${bgGradient === g ? 'ring-2 ring-violet-500 ring-offset-2' : ''}`}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <input
                ref={fileRef}
                type="file"
                accept={mediaType === 'image' ? 'image/*' : 'video/*'}
                className="hidden"
                onChange={async (e) => {
                  if (!e.target.files?.length) return;
                  const uploaded = await uploadFiles(e.target.files);
                  if (uploaded[0]) setMediaUrl(uploaded[0].url);
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full py-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 flex flex-col items-center gap-2"
              >
                <Upload className="w-5 h-5" />
                {mediaUrl ? 'Uploaded! Click to replace' : `Upload ${mediaType}`}
              </button>
            </div>
          )}

          <select
            value={privacy}
            onChange={(e) => setPrivacy(e.target.value as 'public' | 'friends')}
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700"
          >
            <option value="public">Visible to everyone</option>
            <option value="friends">Friends only</option>
          </select>

          <button
            type="button"
            onClick={createStory}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium hover:bg-violet-800"
          >
            Publish story
          </button>
        </div>
      </Modal>
    </div>
  );
}
