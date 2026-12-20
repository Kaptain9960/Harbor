import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Globe,
  Layers,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  Palette,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Type,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, uploadFiles } from '../../lib/api.ts';
import {
  ACCENT_PALETTES,
  type AccentPresetId,
  type BubbleStyleId,
  type FontFamilyId,
  type FontScaleId,
  type GlassLevelId,
  type RoundnessId,
  type ThemePreferences,
} from '../../lib/theme.ts';
import type { FeedPost, UserPrivacySettings, UserProfile } from '../../types/app.ts';
import { Avatar, ClayToggle, Modal, SafeImage } from '../ui/Primitives.tsx';

export function ProfileView({
  me,
  username,
  onMessageUser,
  onUpdatedMe,
  onToast,
}: {
  me: UserProfile;
  username: string;
  onMessageUser: (userId: number) => void;
  onUpdatedMe: (u: UserProfile) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [data, setData] = useState<{
    profile: UserProfile;
    stats: { friendsCount: number; followersCount: number; followingCount: number; mutualFriendsCount: number; postsCount: number };
    relationship: { isSelf: boolean; isFriend: boolean; isFollowing: boolean };
    posts: FeedPost[];
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [fullName, setFullName] = useState('');
  const avatarInput = useRef<HTMLInputElement | null>(null);
  const coverInput = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    const res = await apiFetch<NonNullable<typeof data>>(`/api/users/${encodeURIComponent(username)}`);
    setData(res);
    if (res.relationship.isSelf) {
      setFullName(res.profile.fullName);
      setBio(res.profile.bio);
      setLocation(res.profile.location);
      setWebsite(res.profile.website);
    }
  };

  useEffect(() => {
    load();
  }, [username]);

  if (!data) return <div className="p-8 text-sm text-slate-400">Loading profile...</div>;
  const { profile, stats, relationship, posts } = data;

  const uploadProfilePhoto = async (field: 'avatarUrl' | 'coverUrl', files: FileList | null) => {
    if (!files?.length) return;
    const uploaded = await uploadFiles(files);
    if (!uploaded[0]) return;
    const res = await apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({ [field]: uploaded[0].url }),
    });
    onUpdatedMe(res.user);
    load();
    onToast(field === 'avatarUrl' ? 'Profile photo updated' : 'Cover photo updated');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <section className="rounded-3xl overflow-hidden bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800">
        <div className="relative h-48 sm:h-60 bg-slate-900">
          <SafeImage
            src={profile.coverUrl || '/src/assets/images/cover_editorial_horizon_1797800520513.jpg'}
            alt="Cover"
            className="w-full h-full object-cover"
          />
          {relationship.isSelf && (
            <>
              <input ref={coverInput} type="file" accept="image/*" className="hidden" onChange={(e) => uploadProfilePhoto('coverUrl', e.target.files)} />
              <button
                type="button"
                onClick={() => coverInput.current?.click()}
                className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-black/60 text-white text-xs flex items-center gap-1.5 backdrop-blur-sm"
              >
                <Camera className="w-3.5 h-3.5" /> Change cover
              </button>
            </>
          )}
        </div>
        <div className="px-6 pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-10 mb-4 relative z-10">
            <div className="relative">
              <Avatar name={profile.fullName} src={profile.avatarUrl} size="xl" online={profile.isOnline} verified={profile.isVerified} />
              {relationship.isSelf && (
                <>
                  <input ref={avatarInput} type="file" accept="image/*" className="hidden" onChange={(e) => uploadProfilePhoto('avatarUrl', e.target.files)} />
                  <button
                    type="button"
                    onClick={() => avatarInput.current?.click()}
                    aria-label="Upload avatar"
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-violet-700 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#1B152A]"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {relationship.isSelf ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Edit profile
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onMessageUser(profile.id)}
                    className="px-4 py-2 rounded-xl bg-violet-700 text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Message
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/follow/${profile.id}`, { method: 'POST' });
                      load();
                    }}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                  >
                    {relationship.isFollowing ? 'Following' : 'Follow'}
                  </button>
                </>
              )}
            </div>
          </div>

          <h2 className="font-display text-2xl font-bold">{profile.fullName}</h2>
          <p className="text-sm text-slate-500">@{profile.username} {profile.isVerified ? '· Verified' : ''}</p>
          {profile.bio && <p className="text-sm text-slate-700 dark:text-slate-200 mt-3 max-w-2xl leading-relaxed">{profile.bio}</p>}

          <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-slate-500">
            {profile.location && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {profile.location}</span>}
            {profile.website && (
              <a href={profile.website} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-violet-700 dark:text-violet-400 hover:underline">
                <Globe className="w-3.5 h-3.5" /> {profile.website}
              </a>
            )}
            {profile.email && <span>Email: {profile.email}</span>}
            {profile.phone && <span>Phone: {profile.phone}</span>}
          </div>

          <div className="flex flex-wrap gap-6 mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs font-mono tabular-nums">
            <span><strong className="text-slate-900 dark:text-white">{stats.friendsCount}</strong> friends</span>
            <span><strong className="text-slate-900 dark:text-white">{stats.followersCount}</strong> followers</span>
            <span><strong className="text-slate-900 dark:text-white">{stats.followingCount}</strong> following</span>
            {!relationship.isSelf && <span><strong className="text-slate-900 dark:text-white">{stats.mutualFriendsCount}</strong> mutual</span>}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Posts ({posts.length})</h3>
        {!posts.length ? (
          <p className="text-xs text-slate-500">No posts shared yet.</p>
        ) : (
          posts.map((p) => (
            <div key={p.id} className="p-5 rounded-2xl bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs text-slate-400">{formatRelativeTime(p.createdAt)} · {p.visibility}</div>
              <p className="text-sm whitespace-pre-wrap">{p.body}</p>
            </div>
          ))
        )}
      </section>

      <Modal open={editing} title="Edit profile" onClose={() => setEditing(false)}>
        <div className="space-y-3">
          <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Biography" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://yourwebsite.com" className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <button
            type="button"
            onClick={async () => {
              const res = await apiFetch<{ user: UserProfile }>('/api/profile', {
                method: 'PATCH',
                body: JSON.stringify({ fullName, bio, location, website }),
              });
              onUpdatedMe(res.user);
              setEditing(false);
              load();
              onToast('Profile saved');
            }}
            className="w-full py-2.5 rounded-xl bg-violet-700 text-white text-sm font-medium"
          >
            Save changes
          </button>
        </div>
      </Modal>
    </div>
  );
}

export function SettingsView({
  me,
  themePrefs,
  onUpdateThemePrefs,
  onResetThemePrefs,
  onUpdatedMe,
  onLoggedOut,
  onToast,
}: {
  me: UserProfile;
  themePrefs: ThemePreferences;
  onUpdateThemePrefs: (patch: Partial<ThemePreferences>) => void;
  onResetThemePrefs: () => void;
  onUpdatedMe: (u: UserProfile) => void;
  onLoggedOut: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [privacy, setPrivacy] = useState<UserPrivacySettings>(
    me.privacySettings ?? {
      phoneVisibility: 'friends',
      emailVisibility: 'private',
      birthdayVisibility: 'friends',
      showOnlineStatus: true,
      showLastSeen: true,
      allowSearchByPhone: true,
      allowReadReceipts: true,
    },
  );
  const [sessions, setSessions] = useState<Array<{ id: number; deviceLabel: string; ipAddress: string; lastActiveAt: string; isCurrent: boolean }>>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [twoFaSetup, setTwoFaSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');

  const loadSessions = async () => {
    const res = await apiFetch<{ sessions: typeof sessions }>('/api/auth/sessions');
    setSessions(res.sessions);
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const savePrivacy = async (next: UserPrivacySettings) => {
    setPrivacy(next);
    const res = await apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({ privacySettings: next }),
    });
    onUpdatedMe(res.user);
    onToast('Privacy settings updated');
  };

  const accentList = Object.values(ACCENT_PALETTES);
  const glassOptions: Array<{ id: GlassLevelId; label: string; desc: string; blurPreview: string }> = [
    { id: 'off', label: 'Solid Clay', desc: 'Crisp opaque', blurPreview: 'bg-white/95 dark:bg-[#221a38]/95' },
    { id: 'subtle', label: 'Subtle Glass', desc: 'Light frost', blurPreview: 'bg-white/75 dark:bg-[#221a38]/75 backdrop-blur-sm' },
    { id: 'frosted', label: 'Frosted', desc: 'Balanced blur', blurPreview: 'bg-white/55 dark:bg-[#221a38]/55 backdrop-blur-md' },
    { id: 'crystal', label: 'Crystal', desc: 'Ultra translucent', blurPreview: 'bg-white/35 dark:bg-[#221a38]/35 backdrop-blur-xl' },
  ];
  const bubbleOptions: Array<{ id: BubbleStyleId; label: string; desc: string }> = [
    { id: 'pastel', label: 'Soft Pastel', desc: 'Tinted clay pillow' },
    { id: 'vibrant', label: 'Vibrant Gradient', desc: 'Rich glossy color' },
    { id: 'minimal', label: 'Minimal', desc: 'Light crisp outline' },
  ];
  const roundnessOptions: Array<{ id: RoundnessId; label: string; preview: string }> = [
    { id: 'classic', label: 'Classic', preview: 'rounded-lg' },
    { id: 'rounded', label: 'Rounded', preview: 'rounded-2xl' },
    { id: 'pillowy', label: 'Pillowy Clay', preview: 'rounded-[22px]' },
  ];
  const fontScaleOptions: Array<{ id: FontScaleId; label: string; sample: string }> = [
    { id: 'compact', label: 'Compact', sample: 'text-xs' },
    { id: 'default', label: 'Default', sample: 'text-sm' },
    { id: 'large', label: 'Large', sample: 'text-base' },
  ];
  const fontFamilyOptions: Array<{ id: FontFamilyId; label: string; family: string }> = [
    { id: 'dm', label: 'DM Sans', family: '"DM Sans", ui-sans-serif, system-ui, sans-serif' },
    { id: 'jakarta', label: 'Plus Jakarta', family: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif' },
    { id: 'system', label: 'System Clean', family: 'ui-sans-serif, system-ui, -apple-system, sans-serif' },
  ];
  const activePalette = ACCENT_PALETTES[themePrefs.accent] || ACCENT_PALETTES.violet;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Settings &amp; Personalization</h2>
          <p className="text-sm text-[#6E6186] dark:text-[#B3A5CC]">
            Customize theme colors, frosted glass, bubbles, typography, 3D depth, privacy, and security.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onResetThemePrefs();
            onToast('Theme reset to default');
          }}
          className="clay-btn-soft px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset theme
        </button>
      </div>

      {/* 1. Theme Personalization Deck */}
      <section className="clay-panel p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-2xl flex items-center justify-center text-white shadow-md"
              style={{ background: `linear-gradient(145deg, ${activePalette.light}, ${activePalette.main})` }}
            >
              <Palette className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold">Theme &amp; Personalization</h3>
              <p className="text-xs text-[#6E6186] dark:text-[#B3A5CC]">Changes preview live and save automatically on this device.</p>
            </div>
          </div>

          <div className="flex p-1 rounded-2xl bg-violet-100/70 dark:bg-[#140F22] border border-white/60 dark:border-violet-400/15">
            <button
              type="button"
              onClick={() => onUpdateThemePrefs({ mode: 'light' })}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                themePrefs.mode === 'light'
                  ? 'bg-white text-[#211734] shadow-sm'
                  : 'text-[#6E6186] dark:text-[#9F91BA]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateThemePrefs({ mode: 'dark' })}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                themePrefs.mode === 'dark'
                  ? 'bg-[#2A2044] text-white shadow-sm'
                  : 'text-[#6E6186] dark:text-[#9F91BA]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
          </div>
        </div>

        {/* Live Mini Glass & Chat-Bubble Preview */}
        <div className="relative overflow-hidden p-4 sm:p-5 rounded-3xl border border-white/70 dark:border-violet-400/20 bg-gradient-to-br from-violet-100/70 via-white/50 to-fuchsia-100/60 dark:from-[#1b1430] dark:via-[#140e24] dark:to-[#24163b]">
          {/* Decorative glowing orbs behind the frosted preview card */}
          <span
            aria-hidden="true"
            className="absolute -top-6 -left-6 w-28 h-28 rounded-full opacity-55 blur-xl pointer-events-none"
            style={{ background: activePalette.light }}
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-8 right-6 w-32 h-32 rounded-full opacity-45 blur-xl pointer-events-none"
            style={{ background: activePalette.main }}
          />
          <span
            aria-hidden="true"
            className="absolute top-6 right-1/3 w-16 h-16 rounded-full opacity-40 blur-lg pointer-events-none bg-pink-400"
          />

          <div className="relative clay-panel p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-violet-200/50 dark:border-violet-400/15">
              <div className="flex items-center gap-2">
                <Avatar name={me.fullName} src={me.avatarUrl} size="sm" online />
                <div>
                  <div className="text-xs font-bold leading-tight">Live Theme Preview</div>
                  <div className="text-[10px] text-[#6E6186] dark:text-[#B3A5CC]">
                    {activePalette.label} · {glassOptions.find((g) => g.id === themePrefs.glassLevel)?.label}
                  </div>
                </div>
              </div>
              <span className="clay-btn-purple px-3 py-1 rounded-full text-[10px] font-semibold">
                Active
              </span>
            </div>

            <div className="flex justify-start">
              <div className="clay-bubble-in px-3.5 py-2 text-xs max-w-[78%]">
                Loving the frosted glass and soft 3D depth!
              </div>
            </div>
            <div className="flex justify-end">
              <div className="clay-bubble-out px-3.5 py-2 text-xs max-w-[78%]">
                Everything updates instantly across WeChat.
              </div>
            </div>
          </div>
        </div>

        {/* Accent Color Swatches */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
            Accent color
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {accentList.map((pal) => {
              const selected = themePrefs.accent === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => onUpdateThemePrefs({ accent: pal.id as AccentPresetId })}
                  className={`clay-card flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-left transition-all ${
                    selected ? 'ring-2 scale-[1.01]' : 'hover:scale-[1.01]'
                  }`}
                  style={{
                    boxShadow: selected ? `0 8px 20px -8px ${pal.main}88` : undefined,
                    borderColor: selected ? pal.main : undefined,
                  }}
                >
                  <span
                    className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-white shadow-inner"
                    style={{
                      background: `linear-gradient(145deg, ${pal.light} 0%, ${pal.main} 60%, ${pal.dark} 100%)`,
                    }}
                  >
                    {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                  <span className="text-xs font-semibold truncate">{pal.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Glass Effects & Frosted Surface Finish */}
        <div className="space-y-2.5 pt-2 border-t border-violet-200/40 dark:border-violet-400/10">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
            <Layers className="w-3.5 h-3.5" /> Glass effects &amp; frost
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {glassOptions.map((opt) => {
              const selected = themePrefs.glassLevel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateThemePrefs({ glassLevel: opt.id })}
                  className={`clay-card p-2.5 rounded-2xl text-left space-y-2 transition-all ${
                    selected ? 'ring-2 ring-[var(--accent-main)]' : ''
                  }`}
                >
                  <div
                    className="relative h-11 rounded-xl overflow-hidden flex items-center justify-center"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.light}66 0%, ${activePalette.main}44 100%)`,
                    }}
                  >
                    <span
                      className="w-7 h-7 rounded-full absolute -left-1 top-1"
                      style={{ background: activePalette.main }}
                    />
                    <span className="w-6 h-6 rounded-full absolute right-0 bottom-0 bg-pink-400/80" />
                    <div
                      className={`relative z-10 w-[84%] h-7 rounded-lg border border-white/70 dark:border-white/20 flex items-center justify-center text-[10px] font-bold ${opt.blurPreview}`}
                    >
                      Aa
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-bold leading-tight">{opt.label}</div>
                    <div className="text-[10px] text-[#6E6186] dark:text-[#A99AC4]">{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat Bubble Style & Corner Roundness */}
        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-violet-200/40 dark:border-violet-400/10">
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
              Chat bubble style
            </div>
            <div className="space-y-2">
              {bubbleOptions.map((opt) => {
                const selected = themePrefs.bubbleStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateThemePrefs({ bubbleStyle: opt.id })}
                    className={`clay-card w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-left transition-all ${
                      selected ? 'ring-2 ring-[var(--accent-main)]' : ''
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] text-[#6E6186] dark:text-[#A99AC4]">{opt.desc}</div>
                    </div>
                    <span
                      className="w-10 h-5 rounded-full shrink-0 border"
                      style={{
                        background:
                          opt.id === 'vibrant'
                            ? `linear-gradient(135deg, ${activePalette.light}, ${activePalette.main})`
                            : opt.id === 'minimal'
                              ? 'transparent'
                              : activePalette.bubbleOutBg,
                        borderColor: opt.id === 'minimal' ? activePalette.main : activePalette.bubbleOutBorder,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
              Corner roundness
            </div>
            <div className="space-y-2">
              {roundnessOptions.map((opt) => {
                const selected = themePrefs.roundness === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateThemePrefs({ roundness: opt.id })}
                    className={`clay-card w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-left transition-all ${
                      selected ? 'ring-2 ring-[var(--accent-main)]' : ''
                    }`}
                  >
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span
                      className={`w-12 h-6 border-2 ${opt.preview}`}
                      style={{ borderColor: activePalette.main, background: `${activePalette.main}20` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Typography & Reading Size */}
        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-violet-200/40 dark:border-violet-400/10">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
              <Type className="w-3.5 h-3.5" /> Reading size
            </div>
            <div className="grid grid-cols-3 gap-2">
              {fontScaleOptions.map((opt) => {
                const selected = themePrefs.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateThemePrefs({ fontScale: opt.id })}
                    className={`clay-card py-2.5 px-2 rounded-2xl flex flex-col items-center gap-0.5 transition-all ${
                      selected ? 'ring-2 ring-[var(--accent-main)]' : ''
                    }`}
                  >
                    <span className={`font-bold leading-none ${opt.sample}`}>Aa</span>
                    <span className="text-[10px] text-[#6E6186] dark:text-[#A99AC4]">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
              Font style
            </div>
            <div className="grid grid-cols-3 gap-2">
              {fontFamilyOptions.map((opt) => {
                const selected = themePrefs.fontFamily === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateThemePrefs({ fontFamily: opt.id })}
                    style={{ fontFamily: opt.family }}
                    className={`clay-card py-2.5 px-2 rounded-2xl flex flex-col items-center gap-0.5 transition-all ${
                      selected ? 'ring-2 ring-[var(--accent-main)]' : ''
                    }`}
                  >
                    <span className="text-sm font-bold leading-none">Ab</span>
                    <span className="text-[10px] text-[#6E6186] dark:text-[#A99AC4] truncate max-w-full">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3D Depth, Animations & Cursor Effects */}
        <div className="space-y-3 pt-2 border-t border-violet-200/40 dark:border-violet-400/10">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6E6186] dark:text-[#A99AC4]">
            <Sparkles className="w-3.5 h-3.5" /> 3D depth, motion &amp; cursor
          </div>
          <div className="space-y-2.5">
            <div className="clay-card px-4 py-3 rounded-2xl flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold">3D ambient background scene</div>
                <div className="text-[11px] text-[#6E6186] dark:text-[#A99AC4]">Floating clay bubbles, glass spheres &amp; pearls.</div>
              </div>
              <ClayToggle
                checked={themePrefs.scene3d}
                onChange={(v) => onUpdateThemePrefs({ scene3d: v })}
                label="Toggle 3D ambient scene"
              />
            </div>

            <div className="clay-card px-4 py-3 rounded-2xl flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold">Cursor trail &amp; click ripples</div>
                <div className="text-[11px] text-[#6E6186] dark:text-[#A99AC4]">Frosted halo ring and pearl trail on desktop.</div>
              </div>
              <ClayToggle
                checked={themePrefs.cursorEffects}
                onChange={(v) => onUpdateThemePrefs({ cursorEffects: v })}
                label="Toggle cursor effects"
              />
            </div>

            <div className="clay-card px-4 py-3 rounded-2xl flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold">Calm motion mode</div>
                <div className="text-[11px] text-[#6E6186] dark:text-[#A99AC4]">Soften floating and bounce animations across views.</div>
              </div>
              <ClayToggle
                checked={themePrefs.calmMotion}
                onChange={(v) => onUpdateThemePrefs({ calmMotion: v })}
                label="Toggle calm motion"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Privacy controls */}
      <section className="clay-panel p-5 space-y-4">
        <h3 className="text-sm font-semibold">Profile privacy</h3>
        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          {(['phoneVisibility', 'emailVisibility', 'birthdayVisibility'] as const).map((key) => (
            <label key={key} className="space-y-1">
              <span className="text-slate-500 capitalize">{key.replace('Visibility', '')} visibility</span>
              <select
                value={privacy[key]}
                onChange={(e) => savePrivacy({ ...privacy, [key]: e.target.value as 'public' | 'friends' | 'private' })}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700"
              >
                <option value="public">Public</option>
                <option value="friends">Friends only</option>
                <option value="private">Private</option>
              </select>
            </label>
          ))}
        </div>
        <div className="space-y-2 text-xs">
          {(
            [
              ['showOnlineStatus', 'Show online status to others'],
              ['showLastSeen', 'Show last seen timestamp'],
              ['allowSearchByPhone', 'Allow people to find me by phone number'],
              ['allowReadReceipts', 'Send read receipts in messages'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between py-1">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={privacy[key]}
                onChange={(e) => savePrivacy({ ...privacy, [key]: e.target.checked })}
                className="accent-violet-700 w-4 h-4"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Security: 2FA */}
      <section className="clay-panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-violet-600" /> Two-factor authentication (TOTP)
            </h3>
            <p className="text-xs text-slate-500">Protect logins with an authenticator app.</p>
          </div>
          {me.twoFactorEnabled ? (
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/auth/2fa/disable', { method: 'POST' });
                onUpdatedMe({ ...me, twoFactorEnabled: false });
                onToast('Two-factor authentication disabled');
              }}
              className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs font-medium"
            >
              Disable 2FA
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ secret: string; qrDataUrl: string }>('/api/auth/2fa/setup', { method: 'POST' });
                setTwoFaSetup(res);
              }}
              className="px-3 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-medium"
            >
              Enable 2FA
            </button>
          )}
        </div>
        {twoFaSetup && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center gap-4">
            <img src={twoFaSetup.qrDataUrl} alt="2FA QR code" className="w-32 h-32 rounded-lg bg-white p-1" />
            <div className="space-y-2 flex-1">
              <p className="text-xs text-slate-500">Scan with Google Authenticator or Authy, or enter secret:</p>
              <code className="block text-xs font-mono bg-white dark:bg-[#1B152A] px-2.5 py-1.5 rounded">{twoFaSetup.secret}</code>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="6-digit code"
                  className="px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#1B152A] border border-slate-200 dark:border-slate-700 font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ code: totpCode }) });
                    setTwoFaSetup(null);
                    setTotpCode('');
                    onUpdatedMe({ ...me, twoFactorEnabled: true });
                    onToast('2FA enabled');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-medium"
                >
                  Verify &amp; activate
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Change password */}
      <section className="clay-panel p-5 space-y-3">
        <h3 className="text-sm font-semibold">Change password</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current password (blank if Google-only)" className="px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (8+ chars)" className="px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#120E1D] border border-slate-200 dark:border-slate-700 outline-none" />
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await apiFetch('/api/auth/change-password', {
                method: 'POST',
                body: JSON.stringify({ currentPassword, newPassword }),
              });
              setCurrentPassword('');
              setNewPassword('');
              onToast('Password updated');
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Update failed', 'error');
            }
          }}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
        >
          Update password
        </button>
      </section>

      {/* Active sessions */}
      <section className="clay-panel p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-slate-500" /> Active sessions
          </h3>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/auth/sessions/revoke-others', { method: 'POST' });
              loadSessions();
              onToast('Signed out of other devices');
            }}
            className="text-xs text-violet-700 dark:text-violet-400 hover:underline"
          >
            Log out other devices
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between py-2.5 text-xs">
              <div>
                <div className="font-medium">
                  {s.deviceLabel} {s.isCurrent && <span className="text-violet-600 ml-1">· This device</span>}
                </div>
                <div className="text-slate-400 font-mono tabular-nums">{s.ipAddress || 'Unknown IP'} · {formatRelativeTime(s.lastActiveAt)}</div>
              </div>
              {!s.isCurrent && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/auth/sessions/${s.id}`, { method: 'DELETE' });
                    loadSessions();
                  }}
                  className="text-red-500 hover:underline"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Data export & Account deletion */}
      <section className="clay-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <a
          href="/api/auth/export-data"
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Download className="w-3.5 h-3.5" /> Export my data (JSON)
        </a>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/auth/logout', { method: 'POST' });
              onLoggedOut();
            }}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm('Permanently delete your account and all associated data?')) return;
              await apiFetch('/api/auth/account', { method: 'DELETE' });
              onLoggedOut();
            }}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete account
          </button>
        </div>
      </section>
    </div>
  );
}
