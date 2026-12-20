import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Flag,
  Image,
  Link as LinkIcon,
  MapPin,
  MessageCircle,
  Plus,
  Repeat2,
  Send,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, uploadFiles } from '../../lib/api.ts';
import type { FeedPost, MediaItem, StoryItem, UserProfile } from '../../types/app.ts';
import { Avatar, EmptyState, Modal, SafeImage, SkeletonRows } from '../ui/Primitives.tsx';

const REACTIONS = [
  { key: 'like', label: 'Like', emoji: '👍' },
  { key: 'love', label: 'Love', emoji: '❤️' },
  { key: 'care', label: 'Care', emoji: '🤗' },
  { key: 'haha', label: 'Haha', emoji: '😂' },
  { key: 'wow', label: 'Wow', emoji: '😮' },
  { key: 'sad', label: 'Sad', emoji: '😢' },
  { key: 'angry', label: 'Angry', emoji: '😠' },
];

export function FeedView({
  me,
  onOpenStories,
  onOpenProfile,
  onToast,
}: {
  me: UserProfile;
  onOpenStories: () => void;
  onOpenProfile: (username: string) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [mode, setMode] = useState<'chronological' | 'recommended'>('chronological');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'friends' | 'private'>('public');
  const [location, setLocation] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [posting, setPosting] = useState(false);
  const [expandedComments, setExpandedComments] = useState<Record<number, Array<{ id: number; body: string; createdAt: string; author: UserProfile }>>>({});
  const [commentInputs, setCommentInputs] = useState<Record<number, string>>({});
  const [reportTarget, setReportTarget] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadFeed = async () => {
    setLoading(true);
    try {
      const [feedRes, storyRes] = await Promise.all([
        apiFetch<{ posts: FeedPost[] }>(`/api/feed?mode=${mode}`),
        apiFetch<{ stories: StoryItem[] }>('/api/stories'),
      ]);
      setPosts(feedRes.posts);
      setStories(storyRes.stories);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load feed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeed();
  }, [mode]);

  const handleUploadMedia = async (files: FileList | null) => {
    if (!files || !files.length) return;
    try {
      const uploaded = await uploadFiles(files);
      setMedia((prev) => [
        ...prev,
        ...uploaded.map((u) => ({
          url: u.url,
          fileName: u.fileName,
          mimeType: u.mimeType,
          type: (u.category === 'image' ? 'image' : u.category === 'video' ? 'video' : 'document') as MediaItem['type'],
        })),
      ]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Media upload failed', 'error');
    }
  };

  const publishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() && !media.length && !linkUrl.trim()) return;
    setPosting(true);
    try {
      const res = await apiFetch<{ post: FeedPost }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          body,
          mediaJson: media,
          location: location.trim() || undefined,
          linkUrl: linkUrl.trim() || undefined,
          visibility,
        }),
      });
      setPosts((prev) => [res.post, ...prev]);
      setBody('');
      setLocation('');
      setLinkUrl('');
      setMedia([]);
      onToast('Post published');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish post', 'error');
    } finally {
      setPosting(false);
    }
  };

  const toggleComments = async (postId: number) => {
    if (expandedComments[postId]) {
      setExpandedComments((prev) => {
        const next = { ...prev };
        delete next[postId];
        return next;
      });
      return;
    }
    const res = await apiFetch<{ comments: Array<{ id: number; body: string; createdAt: string; author: UserProfile }> }>(
      `/api/posts/${postId}/comments`,
    );
    setExpandedComments((prev) => ({ ...prev, [postId]: res.comments }));
  };

  const submitComment = async (postId: number) => {
    const val = (commentInputs[postId] ?? '').trim();
    if (!val) return;
    const res = await apiFetch<{ comment: { id: number; body: string; createdAt: string; author: UserProfile } }>(
      `/api/posts/${postId}/comments`,
      { method: 'POST', body: JSON.stringify({ body: val }) },
    );
    setExpandedComments((prev) => ({ ...prev, [postId]: [...(prev[postId] ?? []), res.comment] }));
    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, commentCount: p.commentCount + 1 } : p)));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Stories strip */}
      <section className="flex items-center gap-3 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={onOpenStories}
          className="shrink-0 w-24 h-36 rounded-2xl border border-dashed border-violet-500/50 bg-violet-50/50 dark:bg-violet-950/20 flex flex-col items-center justify-center gap-2 hover:bg-violet-50 dark:hover:bg-violet-950/30 transition-colors"
        >
          <span className="w-9 h-9 rounded-full bg-violet-700 text-white flex items-center justify-center">
            <Plus className="w-4 h-4" />
          </span>
          <span className="text-xs font-medium text-violet-900 dark:text-violet-200">Add story</span>
        </button>
        {stories.slice(0, 8).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={onOpenStories}
            className={`shrink-0 relative w-24 h-36 rounded-2xl overflow-hidden text-left p-2.5 flex flex-col justify-between bg-gradient-to-br ${s.bgGradient} text-white`}
          >
            {s.mediaUrl && s.mediaType === 'image' && (
              <SafeImage src={s.mediaUrl} alt={s.author.fullName} className="absolute inset-0 w-full h-full object-cover" />
            )}
            <div className="absolute inset-0 bg-black/25" />
            <div className="relative z-10">
              <Avatar name={s.author.fullName} src={s.author.avatarUrl} size="xs" />
            </div>
            <span className="relative z-10 text-[11px] font-semibold line-clamp-2 leading-tight">
              {s.author.fullName}
            </span>
          </button>
        ))}
      </section>

      {/* Post composer */}
      <form
        onSubmit={publishPost}
        className="rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
      >
        <div className="flex items-start gap-3">
          <Avatar name={me.fullName} src={me.avatarUrl} size="sm" />
          <textarea
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={`Share an update, ${me.fullName.split(' ')[0]}...`}
            className="flex-1 resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none py-1.5"
          />
        </div>

        {media.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {media.map((m, idx) => (
              <div key={idx} className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                {m.type === 'image' ? (
                  <SafeImage src={m.url} alt={m.fileName} className="w-full h-36 object-cover" />
                ) : (
                  <div className="p-3 text-xs truncate">{m.fileName}</div>
                )}
                <button
                  type="button"
                  onClick={() => setMedia((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-xs"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="relative">
            <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="Optional link URL"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#120E1D] border border-slate-200/70 dark:border-slate-800 outline-none"
            />
          </div>
          <div className="relative">
            <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Optional location"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#120E1D] border border-slate-200/70 dark:border-slate-800 outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,video/*,.pdf,.doc,.docx"
              className="hidden"
              onChange={(e) => handleUploadMedia(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Image className="w-4 h-4 text-violet-600" />
              Photo / Video
            </button>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'public' | 'friends' | 'private')}
              className="px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-[#120E1D] text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="public">Public</option>
              <option value="friends">Friends</option>
              <option value="private">Only me</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={posting || (!body.trim() && !media.length && !linkUrl.trim())}
            className="px-4 py-1.5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-medium disabled:opacity-40"
          >
            {posting ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </form>

      {/* Feed mode switcher */}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">News Feed</h2>
        <div className="flex p-1 rounded-lg bg-slate-100 dark:bg-[#1B152A] border border-slate-200/70 dark:border-slate-800">
          {(['chronological', 'recommended'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                mode === m
                  ? 'bg-white dark:bg-[#241C38] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {m === 'chronological' ? 'Latest' : 'Recommended'}
            </button>
          ))}
        </div>
      </div>

      {/* Posts list */}
      {loading ? (
        <SkeletonRows count={3} />
      ) : !posts.length ? (
        <EmptyState
          icon={<MessageCircle className="w-6 h-6" />}
          title="Your feed is quiet right now"
          description="Publish your first update above, or connect with friends to see their posts here."
        />
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <article
              key={post.id}
              className="rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenProfile(post.author.username)}
                  className="flex items-center gap-3 text-left"
                >
                  <Avatar name={post.author.fullName} src={post.author.avatarUrl} verified={post.author.isVerified} />
                  <div>
                    <div className="text-sm font-semibold">{post.author.fullName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      @{post.author.username} · {formatRelativeTime(post.createdAt)} · {post.visibility}
                      {post.location ? ` · ${post.location}` : ''}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1">
                  {post.authorId === me.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
                        setPosts((prev) => prev.filter((p) => p.id !== post.id));
                        onToast('Post deleted');
                      }}
                      aria-label="Delete post"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReportTarget(post.id)}
                    aria-label="Report post"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {post.isRepost && (
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Repeat2 className="w-3.5 h-3.5" /> Reposted
                </div>
              )}

              {post.body && (
                <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">
                  {post.body}
                </p>
              )}

              {post.linkUrl && (
                <a
                  href={post.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block p-3 rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-800 text-xs text-violet-700 dark:text-violet-400 truncate hover:underline"
                >
                  {post.linkUrl}
                </a>
              )}

              {post.mediaJson.length > 0 && (
                <div className={`grid gap-2 ${post.mediaJson.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {post.mediaJson.map((m, idx) =>
                    m.type === 'image' ? (
                      <SafeImage
                        key={idx}
                        src={m.url}
                        alt={m.fileName}
                        className="w-full max-h-96 object-cover rounded-xl bg-slate-100 dark:bg-slate-800"
                      />
                    ) : m.type === 'video' ? (
                      <video key={idx} src={m.url} controls className="w-full rounded-xl max-h-96" />
                    ) : (
                      <a
                        key={idx}
                        href={`${m.url}?download=1`}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-[#120E1D] text-xs font-medium underline"
                      >
                        Download {m.fileName}
                      </a>
                    ),
                  )}
                </div>
              )}

              {/* Interaction counts */}
              <div className="flex items-center justify-between text-xs text-slate-500 pt-1 font-mono tabular-nums">
                <span>{post.reactionTotal} reactions</span>
                <span>{post.commentCount} comments</span>
              </div>

              {/* Reaction bar */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                <div className="flex items-center gap-0.5 flex-wrap">
                  {REACTIONS.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      title={r.label}
                      onClick={async () => {
                        const res = await apiFetch<{
                          myReaction: string | null;
                          reactionCounts: Record<string, number>;
                          reactionTotal: number;
                        }>(`/api/posts/${post.id}/react`, {
                          method: 'POST',
                          body: JSON.stringify({ reaction: r.key }),
                        });
                        setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...res } : p)));
                      }}
                      className={`px-2 py-1 rounded-lg text-xs transition-colors flex items-center gap-1 ${
                        post.myReaction === r.key
                          ? 'bg-violet-700/12 dark:bg-violet-400/20 text-violet-800 dark:text-violet-200 font-medium'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500'
                      }`}
                    >
                      <span>{r.emoji}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleComments(post.id)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> Comment
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/posts/${post.id}/repost`, { method: 'POST', body: JSON.stringify({}) });
                      loadFeed();
                      onToast('Reposted to your feed');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                  >
                    <Repeat2 className="w-3.5 h-3.5" /> Repost
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch<{ isSaved: boolean }>('/api/save', {
                        method: 'POST',
                        body: JSON.stringify({ itemType: 'post', itemId: post.id }),
                      });
                      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, isSaved: res.isSaved } : p)));
                      onToast(res.isSaved ? 'Saved' : 'Removed from saved');
                    }}
                    aria-label="Save post"
                    className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      post.isSaved ? 'text-violet-700 dark:text-violet-400' : 'text-slate-500'
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${post.isSaved ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Comments thread */}
              {expandedComments[post.id] && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  {expandedComments[post.id].map((c) => (
                    <div key={c.id} className="flex items-start gap-2.5">
                      <Avatar name={c.author.fullName} src={c.author.avatarUrl} size="xs" />
                      <div className="flex-1 rounded-xl bg-slate-50 dark:bg-[#120E1D] px-3 py-2 text-xs">
                        <span className="font-semibold mr-2">{c.author.fullName}</span>
                        <span className="text-slate-400">{formatRelativeTime(c.createdAt)}</span>
                        <p className="mt-1 text-slate-700 dark:text-slate-200">{c.body}</p>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={commentInputs[post.id] ?? ''}
                      onChange={(e) => setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitComment(post.id);
                      }}
                      placeholder="Write a comment..."
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-[#120E1D] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => submitComment(post.id)}
                      className="w-8 h-8 rounded-lg bg-violet-700 text-white flex items-center justify-center"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Report Modal */}
      <Modal open={reportTarget !== null} title="Report post" onClose={() => setReportTarget(null)}>
        <div className="space-y-3">
          <p className="text-xs text-slate-500">Tell our moderators why this post violates community standards.</p>
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700"
          >
            <option value="">Select reason...</option>
            <option value="Spam or misleading">Spam or misleading</option>
            <option value="Harassment or abuse">Harassment or abuse</option>
            <option value="Unsafe content">Unsafe content</option>
            <option value="Privacy violation">Privacy violation</option>
          </select>
          <button
            type="button"
            disabled={!reportReason}
            onClick={async () => {
              await apiFetch('/api/reports', {
                method: 'POST',
                body: JSON.stringify({ targetType: 'post', targetId: reportTarget, reason: reportReason }),
              });
              setReportTarget(null);
              setReportReason('');
              onToast('Report submitted for review');
            }}
            className="w-full py-2 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 disabled:opacity-40"
          >
            Submit report
          </button>
        </div>
      </Modal>
    </div>
  );
}
