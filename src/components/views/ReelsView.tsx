import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, ChevronDown, ChevronUp, Film, Heart, MessageCircle, Plus, Send, Upload } from 'lucide-react';
import { apiFetch, uploadFiles } from '../../lib/api.ts';
import type { ReelItem, UserProfile } from '../../types/app.ts';
import { Avatar, EmptyState, Modal } from '../ui/Primitives.tsx';

export function ReelsView({
  onToast,
}: {
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [index, setIndex] = useState(0);
  const [showUpload, setShowUpload] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [comments, setComments] = useState<Array<{ id: number; body: string; author: UserProfile }>>([]);
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    const res = await apiFetch<{ reels: ReelItem[] }>('/api/reels');
    setReels(res.reels);
  };

  useEffect(() => {
    load();
  }, []);

  const current = reels[index] ?? null;

  useEffect(() => {
    if (!current) return;
    apiFetch(`/api/reels/${current.id}/view`, { method: 'POST' }).catch(() => {});
  }, [current?.id]);

  const publish = async () => {
    try {
      await apiFetch('/api/reels', {
        method: 'POST',
        body: JSON.stringify({ videoUrl, caption, hashtags }),
      });
      setShowUpload(false);
      setVideoUrl('');
      setCaption('');
      setHashtags('');
      load();
      onToast('Reel published');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish reel', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Reels &amp; Short Videos</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Vertical short-form videos from creators on WeChat.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowUpload(true)}
          className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium flex items-center gap-1.5 hover:bg-violet-800 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Upload video
        </button>
      </div>

      {!current ? (
        <EmptyState
          icon={<Film className="w-6 h-6" />}
          title="No reels uploaded yet"
          description="Be the first to share a short vertical video with the community."
          action={
            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-medium"
            >
              Upload first reel
            </button>
          }
        />
      ) : (
        <div className="flex items-center justify-center gap-4">
          <div className="relative w-full max-w-sm aspect-[9/16] max-h-[76vh] rounded-3xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl">
            <video key={current.id} src={current.videoUrl} controls autoPlay loop playsInline className="w-full h-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white pointer-events-none">
              <div className="flex items-center gap-2.5 mb-2">
                <Avatar name={current.creator.fullName} src={current.creator.avatarUrl} size="sm" />
                <div>
                  <div className="text-sm font-semibold">{current.creator.fullName}</div>
                  <div className="text-[11px] text-white/75 font-mono tabular-nums">{current.viewsCount} views</div>
                </div>
              </div>
              {current.caption && <p className="text-sm leading-snug">{current.caption}</p>}
              {current.hashtags && <p className="text-xs text-violet-300 mt-1">{current.hashtags}</p>}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              aria-label="Previous reel"
              className="w-11 h-11 rounded-full bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-center disabled:opacity-30"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ liked: boolean }>(`/api/reels/${current.id}/like`, { method: 'POST' });
                setReels((prev) =>
                  prev.map((r) =>
                    r.id === current.id ? { ...r, likedByMe: res.liked, likesCount: r.likesCount + (res.liked ? 1 : -1) } : r,
                  ),
                );
              }}
              className="w-11 h-11 rounded-full bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-xs"
            >
              <Heart className={`w-4 h-4 ${current.likedByMe ? 'fill-red-500 text-red-500' : ''}`} />
              <span className="font-mono text-[10px] tabular-nums">{current.likesCount}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ comments: Array<{ id: number; body: string; author: UserProfile }> }>(
                  `/api/reels/${current.id}/comments`,
                );
                setComments(res.comments);
                setShowComments(true);
              }}
              className="w-11 h-11 rounded-full bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-xs"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="font-mono text-[10px] tabular-nums">{current.commentsCount}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ isSaved: boolean }>('/api/save', {
                  method: 'POST',
                  body: JSON.stringify({ itemType: 'reel', itemId: current.id }),
                });
                setReels((prev) => prev.map((r) => (r.id === current.id ? { ...r, isSaved: res.isSaved } : r)));
                onToast(res.isSaved ? 'Saved' : 'Removed');
              }}
              className="w-11 h-11 rounded-full bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-center"
            >
              <Bookmark className={`w-4 h-4 ${current.isSaved ? 'fill-violet-600 text-violet-600' : ''}`} />
            </button>
            <button
              type="button"
              disabled={index >= reels.length - 1}
              onClick={() => setIndex((i) => Math.min(reels.length - 1, i + 1))}
              aria-label="Next reel"
              className="w-11 h-11 rounded-full bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 flex items-center justify-center disabled:opacity-30"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      <Modal open={showUpload} title="Upload reel" onClose={() => setShowUpload(false)}>
        <div className="space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={async (e) => {
              if (!e.target.files?.length) return;
              const uploaded = await uploadFiles(e.target.files);
              if (uploaded[0]) setVideoUrl(uploaded[0].url);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full py-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 flex flex-col items-center gap-2"
          >
            <Upload className="w-5 h-5" />
            {videoUrl ? 'Video uploaded' : 'Choose short video (MP4, WebM)'}
          </button>
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write a caption"
            className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none"
          />
          <input
            type="text"
            value={hashtags}
            onChange={(e) => setHashtags(e.target.value)}
            placeholder="#wechat #community"
            className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none"
          />
          <button
            type="button"
            disabled={!videoUrl}
            onClick={publish}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium disabled:opacity-40"
          >
            Publish reel
          </button>
        </div>
      </Modal>

      <Modal open={showComments} title="Comments" onClose={() => setShowComments(false)}>
        <div className="space-y-3">
          {comments.map((c) => (
            <div key={c.id} className="flex items-start gap-2.5 text-xs">
              <Avatar name={c.author.fullName} src={c.author.avatarUrl} size="xs" />
              <div>
                <div className="font-semibold">{c.author.fullName}</div>
                <p className="text-slate-600 dark:text-slate-300">{c.body}</p>
              </div>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add comment..."
              className="flex-1 px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-[#120E1D] outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (!current || !commentText.trim()) return;
                const res = await apiFetch<{ comment: { id: number; body: string; author: UserProfile } }>(
                  `/api/reels/${current.id}/comments`,
                  { method: 'POST', body: JSON.stringify({ body: commentText }) },
                );
                setComments((prev) => [...prev, res.comment]);
                setCommentText('');
              }}
              className="w-9 h-9 rounded-xl bg-violet-700 text-white flex items-center justify-center"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
