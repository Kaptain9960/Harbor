import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  Bookmark,
  Box,
  Calendar,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Contact,
  Film,
  Hash,
  Home,
  Layers,
  Menu,
  MessageSquare,
  Moon,
  Newspaper,
  Phone,
  Plus,
  Search,
  Settings,
  Shield,
  Store,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CallOverlay } from './components/CallOverlay.tsx';
import { ClayScene3D } from './components/ClayScene3D.tsx';
import { CursorEffects } from './components/CursorEffects.tsx';
import { Avatar, BrandLogo, ClayTilt, MASCOT_3D_URL } from './components/ui/Primitives.tsx';
import { AdminView } from './components/views/AdminView.tsx';
import { CallsView } from './components/views/CallsView.tsx';
import { ConnectionsView } from './components/views/ConnectionsView.tsx';
import { EventsLiveView } from './components/views/EventsLiveView.tsx';
import { FeedView } from './components/views/FeedView.tsx';
import { GroupsView } from './components/views/GroupsView.tsx';
import { MarketplacePagesView } from './components/views/MarketplacePagesView.tsx';
import { MessagesView } from './components/views/MessagesView.tsx';
import { ProfileView, SettingsView } from './components/views/ProfileSettingsView.tsx';
import { ReelsView } from './components/views/ReelsView.tsx';
import { StoriesView } from './components/views/StoriesView.tsx';
import {
  GlobalSearchView,
  HomeOverviewView,
  NotificationsView,
  SavedItemsView,
} from './components/views/UtilityViews.tsx';
import { apiFetch, setAuthToken } from './lib/api.ts';
import { ensureKeyPair } from './lib/e2ee.ts';
import {
  applyThemePrefs,
  DEFAULT_THEME_PREFS,
  loadThemePrefs,
  saveThemePrefs,
  type ThemePreferences,
} from './lib/theme.ts';
import { harborSocket } from './lib/ws.ts';
import type { ActiveCallSession, Conversation, NavSection, UserProfile } from './types/app.ts';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [section, setSection] = useState<NavSection>('messages');
  const [activeProfileUsername, setActiveProfileUsername] = useState<string>('');
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [newChatNonce, setNewChatNonce] = useState(0);
  const [openArchivedChats, setOpenArchivedChats] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [announcements, setAnnouncements] = useState<Array<{ id: number; title: string; body: string; severity: string }>>([]);
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => loadThemePrefs());

  const updateThemePrefs = (patch: Partial<ThemePreferences>) => {
    setThemePrefs((prev) => ({ ...prev, ...patch }));
  };

  const resetThemePrefs = () => {
    setThemePrefs(DEFAULT_THEME_PREFS);
  };

  const glassActive = themePrefs.glassLevel !== 'off';

  const urlInviteCode = new URLSearchParams(window.location.search).get('invite') ?? undefined;

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    window.setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    applyThemePrefs(themePrefs);
    saveThemePrefs(themePrefs);
  }, [themePrefs]);

  useEffect(() => {
    apiFetch<{ user: UserProfile }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setActiveProfileUsername(res.user.username);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, []);

  const refreshCounts = async () => {
    try {
      const [nRes, cRes] = await Promise.all([
        apiFetch<{ unreadCount: number }>('/api/notifications'),
        apiFetch<{ conversations: Conversation[] }>('/api/conversations'),
      ]);
      setUnreadNotifs(nRes.unreadCount);
      setUnreadChats(cRes.conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!user) {
      harborSocket.disconnect();
      return;
    }

    ensureKeyPair(user.id).then((pubJwk) => {
      if (pubJwk) {
        apiFetch('/api/auth/public-key', {
          method: 'POST',
          body: JSON.stringify({ publicKeyJwk: pubJwk }),
        }).catch(() => {});
      }
    });

    harborSocket.connect();
    refreshCounts();
    apiFetch<{ announcements: typeof announcements }>('/api/announcements')
      .then((r) => setAnnouncements(r.announcements))
      .catch(() => {});

    const offNotif = harborSocket.on('notification:new', () => refreshCounts());
    const offMsg = harborSocket.on('message:new', () => refreshCounts());
    const offConv = harborSocket.on('conversation:updated', () => refreshCounts());

    const offCall = harborSocket.on('call:incoming', (raw) => {
      const data = raw as {
        callId: number;
        callType: 'audio' | 'video';
        caller: UserProfile;
        conversationId?: number | null;
      };
      setActiveCall({
        callId: data.callId,
        callType: data.callType,
        direction: 'incoming',
        remoteUser: data.caller,
        conversationId: data.conversationId,
      });
    });

    return () => {
      offNotif();
      offMsg();
      offConv();
      offCall();
    };
  }, [user?.id]);

  const startCall = async (targetUser: UserProfile, callType: 'audio' | 'video', conversationId?: number) => {
    try {
      const res = await apiFetch<{ call: { id: number } }>('/api/calls', {
        method: 'POST',
        body: JSON.stringify({ callType, targetUserIds: [targetUser.id], conversationId }),
      });
      setActiveCall({
        callId: res.call.id,
        callType,
        direction: 'outgoing',
        remoteUser: targetUser,
        conversationId,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start call', 'error');
    }
  };

  const openDirectChat = async (targetUserId: number) => {
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      });
      setActiveConversationId(res.conversation.id);
      setOpenArchivedChats(false);
      setSection('messages');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open chat', 'error');
    }
  };

  const openProfile = (username: string) => {
    setActiveProfileUsername(username);
    setSection('profile');
    setDrawerOpen(false);
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#FAF6FB] via-[#F4EEFA] to-[#F7EFFA] dark:from-[#0E0B16] dark:via-[#140F20] dark:to-[#100D18]">
        <div className="flex flex-col items-center gap-3 text-[#6E6186] dark:text-[#B3A5CC] text-sm font-medium">
          <div className="clay-float">
            <BrandLogo size={54} />
          </div>
          <span>Loading WeChat...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <CursorEffects
          enabled={themePrefs.cursorEffects}
          dark={themePrefs.mode === 'dark'}
          accent={themePrefs.accent}
          glass={glassActive}
        />
        <AuthScreen
          initialInviteCode={urlInviteCode}
          onAuthenticated={(u, token) => {
            setAuthToken(token);
            setUser(u);
            setActiveProfileUsername(u.username);
            setSection('messages');
          }}
        />
      </>
    );
  }

  const isStaff = ['moderator', 'admin', 'super_admin'].includes(user.role);

  const primaryNav: Array<{ id: NavSection | 'archived'; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'messages', label: 'Chats', icon: <MessageSquare className="w-4 h-4" />, badge: unreadChats },
    { id: 'groups', label: 'Groups', icon: <Users className="w-4 h-4" /> },
    { id: 'contacts', label: 'Contacts', icon: <Contact className="w-4 h-4" /> },
    { id: 'saved', label: 'Starred', icon: <Bookmark className="w-4 h-4" /> },
    { id: 'archived', label: 'Archived', icon: <Archive className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const moreNav: Array<{ id: NavSection; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'feed', label: 'News Feed', icon: <Newspaper className="w-4 h-4" /> },
    { id: 'calls', label: 'Calls', icon: <Phone className="w-4 h-4" /> },
    { id: 'stories', label: 'Stories', icon: <CircleDot className="w-4 h-4" /> },
    { id: 'reels', label: 'Reels & Videos', icon: <Film className="w-4 h-4" /> },
    { id: 'friends', label: 'Friends', icon: <Hash className="w-4 h-4" /> },
    { id: 'events', label: 'Events & Live', icon: <Calendar className="w-4 h-4" /> },
    { id: 'marketplace', label: 'Marketplace', icon: <Store className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badge: unreadNotifs },
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
    ...(isStaff ? [{ id: 'admin' as NavSection, label: 'Admin', icon: <Shield className="w-4 h-4" /> }] : []),
  ];

  const handleNav = (id: NavSection | 'archived') => {
    if (id === 'archived') {
      setOpenArchivedChats(true);
      setSection('messages');
    } else {
      if (id === 'messages') setOpenArchivedChats(false);
      if (id === 'profile') setActiveProfileUsername(user.username);
      setSection(id);
    }
    setDrawerOpen(false);
  };

  const handleNewChat = () => {
    setOpenArchivedChats(false);
    setSection('messages');
    setNewChatNonce((n) => n + 1);
    setDrawerOpen(false);
  };

  const isNavActive = (id: NavSection | 'archived') => {
    if (id === 'archived') return section === 'messages' && openArchivedChats;
    if (id === 'messages') return section === 'messages' && !openArchivedChats;
    return section === id;
  };

  const renderSidebarNav = () => (
    <>
      <button
        type="button"
        onClick={handleNewChat}
        className="clay-btn-purple w-full h-11 rounded-full text-sm font-semibold flex items-center justify-center gap-2 mb-5 shrink-0"
      >
        <span className="w-5 h-5 rounded-full bg-white text-[#7C1CFA] flex items-center justify-center shadow-sm">
          <Plus className="w-3.5 h-3.5 stroke-[3]" />
        </span>
        New Chat
      </button>

      <nav className="space-y-1 flex-1 overflow-y-auto pr-0.5 min-h-0">
        {primaryNav.map((item) => {
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-[13.5px] font-medium transition-all whitespace-nowrap ${
                active
                  ? 'clay-active-nav font-semibold'
                  : 'text-[#6A5D80] dark:text-[#AFA2C8] hover:bg-violet-50/90 dark:hover:bg-[#231B36] hover:text-[#2D1B4E] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 truncate">
                <span className={active ? 'text-[#7C1CFA] dark:text-violet-300' : 'text-[#8E81A4] dark:text-[#8E7FB0]'}>
                  {item.icon}
                </span>
                {item.label}
              </span>
              {item.badge ? (
                <span className="clay-badge-purple min-w-[20px] h-[20px] px-1.5 rounded-full text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}

        <div className="pt-2">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold text-[#8E81A4] dark:text-[#9889B8] hover:text-[#6B15DF] dark:hover:text-violet-300 transition-colors"
          >
            <span>Explore &amp; Social</span>
            {moreOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {moreOpen && (
            <div className="mt-1 space-y-0.5 pl-1">
              {moreNav.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'clay-active-nav font-semibold'
                        : 'text-[#6A5D80] dark:text-[#AFA2C8] hover:bg-violet-50/80 dark:hover:bg-[#231B36]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      {item.icon}
                      {item.label}
                    </span>
                    {item.badge ? (
                      <span className="clay-badge-purple min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>
    </>
  );

  return (
    <div className="relative min-h-screen flex gap-3 p-0 lg:p-3.5 bg-[#F6F2FA] dark:bg-[#100D18] text-[#1E1530] dark:text-[#F4EFFB]">
      {/* Live Interactive Three.js 3D Ambient Scene & Cursor Effects */}
      <ClayScene3D
        dark={themePrefs.mode === 'dark'}
        accent={themePrefs.accent}
        variant="ambient"
        enabled={themePrefs.scene3d}
      />
      <CursorEffects
        enabled={themePrefs.cursorEffects}
        dark={themePrefs.mode === 'dark'}
        accent={themePrefs.accent}
        glass={glassActive}
      />

      {/* Desktop Floating 3D Clay Sidebar */}
      <aside className="relative z-10 hidden lg:flex w-[228px] xl:w-[240px] flex-col sticky top-3.5 h-[calc(100vh-1.75rem)] clay-panel clay-enter-3d rounded-[28px] p-4 shrink-0 overflow-hidden">
        <button
          type="button"
          onClick={() => handleNav('messages')}
          className="flex items-center gap-2.5 px-1.5 mb-5 text-left shrink-0"
        >
          <BrandLogo size={38} />
          <span className="font-display font-bold text-[21px] tracking-tight text-[#211734] dark:text-white">
            WeChat
          </span>
        </button>

        {renderSidebarNav()}

        {/* Iconic 3D Character Mascot on purple beanbag */}
        {!moreOpen && (
          <div className="mt-2 pt-1 flex justify-center shrink-0">
            <ClayTilt intensity={12} className="w-40 xl:w-44">
              <div className="clay-float relative flex justify-center">
                <img
                  src={MASCOT_3D_URL}
                  alt="WeChat 3D companion sitting on a purple beanbag"
                  referrerPolicy="no-referrer"
                  className="w-36 xl:w-40 h-44 xl:h-48 object-contain object-bottom rounded-2xl mix-blend-multiply dark:mix-blend-normal dark:rounded-3xl dark:ring-1 dark:ring-violet-400/20 pointer-events-none select-none"
                />
              </div>
            </ClayTilt>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 clay-panel h-full p-4 flex flex-col rounded-r-[28px]">
            <div className="flex items-center justify-between mb-4 px-1">
              <div className="flex items-center gap-2.5">
                <BrandLogo size={34} />
                <span className="font-display font-bold text-lg">WeChat</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="w-8 h-8 rounded-full clay-btn-soft flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSidebarNav()}
          </div>
          <div className="flex-1 bg-[#180E2C]/40 backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 gap-3 px-2.5 pt-2.5 pb-20 lg:p-0">
        {/* Top Floating Search & Controls Bar */}
        <header className="sticky top-2.5 lg:top-0 z-30 h-14 flex items-center justify-between gap-4 shrink-0 px-1">
          <div className="flex items-center gap-3 flex-1 max-w-md min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-10 h-10 rounded-2xl clay-panel flex items-center justify-center shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchText.trim()) setSection('search');
              }}
              className="relative flex-1 min-w-0"
            >
              <Search className="w-4 h-4 text-[#8E81A4] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search messages, people, groups..."
                className="clay-pill-input w-full pl-11 pr-4 py-2.5 text-sm rounded-full outline-none placeholder:text-[#9689AD] focus:ring-2 focus:ring-violet-500/25"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => updateThemePrefs({ glassLevel: glassActive ? 'off' : 'frosted' })}
              aria-label={glassActive ? 'Disable glass effects' : 'Enable glass effects'}
              title={glassActive ? `Glass: ${themePrefs.glassLevel}` : 'Glass effects off'}
              className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all ${
                glassActive
                  ? 'clay-active-nav'
                  : 'clay-card text-[#8E81A4]'
              }`}
              style={glassActive ? { color: 'var(--accent-main)' } : undefined}
            >
              <Layers className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !themePrefs.scene3d;
                updateThemePrefs({ scene3d: next, cursorEffects: next });
              }}
              aria-label={themePrefs.scene3d ? 'Disable 3D scene' : 'Enable 3D scene'}
              title={themePrefs.scene3d ? '3D effects on' : '3D effects off'}
              className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all ${
                themePrefs.scene3d
                  ? 'clay-active-nav'
                  : 'clay-card text-[#8E81A4]'
              }`}
              style={themePrefs.scene3d ? { color: 'var(--accent-main)' } : undefined}
            >
              <Box className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateThemePrefs({ mode: themePrefs.mode === 'dark' ? 'light' : 'dark' })}
              aria-label="Toggle color mode"
              className="w-10 h-10 rounded-2xl clay-card flex items-center justify-center text-[#6A5D80] dark:text-[#C4B5FD] hover:text-[var(--accent-main)]"
            >
              {themePrefs.mode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleNav('notifications')}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-2xl clay-card flex items-center justify-center text-[#2B1F40] dark:text-[#E9D5FF] hover:text-[#7C1CFA]"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-b from-[#FF5E4D] to-[#E53935] text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#151122]">
                  {unreadNotifs}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => openProfile(user.username)}
              aria-label="Open profile"
              className="shrink-0 transition-transform hover:scale-105"
            >
              <Avatar name={user.fullName} src={user.avatarUrl} size="md" online />
            </button>
          </div>
        </header>

        {/* Active platform announcements */}
        {announcements.length > 0 && (
          <div className="space-y-2">
            {announcements.slice(0, 1).map((a) => (
              <div
                key={a.id}
                className={`px-4 py-2.5 rounded-2xl text-xs flex items-center justify-between clay-card ${
                  a.severity === 'warning'
                    ? 'text-amber-900 dark:text-amber-200'
                    : 'text-[#4C1D95] dark:text-violet-200'
                }`}
              >
                <span>
                  <strong className="mr-1.5">{a.title}:</strong>
                  {a.body}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Active View Content with 3D entrance transition */}
        <main key={section} className="clay-enter-3d flex-1 min-h-0 flex flex-col">
          {section === 'home' && <HomeOverviewView me={user} onNavigate={handleNav} />}
          {section === 'feed' && (
            <FeedView
              me={user}
              onOpenStories={() => setSection('stories')}
              onOpenProfile={openProfile}
              onToast={showToast}
            />
          )}
          {section === 'messages' && (
            <MessagesView
              me={user}
              initialConversationId={activeConversationId}
              newChatNonce={newChatNonce}
              archivedOnly={openArchivedChats}
              onToggleArchived={(arch) => setOpenArchivedChats(arch)}
              onOpenProfile={openProfile}
              onStartCall={(target, type, convId) => startCall(target, type, convId)}
              onToast={showToast}
            />
          )}
          {(section === 'contacts' || section === 'friends') && (
            <ConnectionsView
              me={user}
              mode={section}
              onMessageUser={openDirectChat}
              onStartCall={(target, type) => startCall(target, type)}
              onOpenProfile={openProfile}
              onToast={showToast}
            />
          )}
          {section === 'calls' && <CallsView me={user} onStartCall={(target, type) => startCall(target, type)} />}
          {section === 'stories' && <StoriesView me={user} onToast={showToast} />}
          {section === 'reels' && <ReelsView onToast={showToast} />}
          {section === 'groups' && (
            <GroupsView
              onOpenConversation={(id) => {
                setActiveConversationId(id);
                setOpenArchivedChats(false);
                setSection('messages');
              }}
              onToast={showToast}
            />
          )}
          {section === 'events' && <EventsLiveView me={user} onToast={showToast} />}
          {section === 'marketplace' && (
            <MarketplacePagesView me={user} onMessageSeller={openDirectChat} onToast={showToast} />
          )}
          {section === 'saved' && <SavedItemsView />}
          {section === 'notifications' && (
            <NotificationsView onChanged={refreshCounts} onNavigate={handleNav} />
          )}
          {section === 'search' && (
            <GlobalSearchView
              initialQuery={searchText}
              onOpenProfile={openProfile}
              onOpenConversation={(id) => {
                setActiveConversationId(id);
                setOpenArchivedChats(false);
                setSection('messages');
              }}
            />
          )}
          {section === 'profile' && (
            <ProfileView
              me={user}
              username={activeProfileUsername || user.username}
              onMessageUser={openDirectChat}
              onUpdatedMe={setUser}
              onToast={showToast}
            />
          )}
          {section === 'settings' && (
            <SettingsView
              me={user}
              themePrefs={themePrefs}
              onUpdateThemePrefs={updateThemePrefs}
              onResetThemePrefs={resetThemePrefs}
              onUpdatedMe={setUser}
              onLoggedOut={() => {
                setAuthToken(null);
                setUser(null);
              }}
              onToast={showToast}
            />
          )}
          {section === 'admin' && isStaff && <AdminView me={user} onToast={showToast} />}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-2 inset-x-2 z-30 h-14 pb-safe clay-panel rounded-[24px] grid grid-cols-5 items-center">
        {(
          [
            ['messages', 'Chats', MessageSquare],
            ['groups', 'Groups', Users],
            ['feed', 'Feed', Newspaper],
            ['calls', 'Calls', Phone],
            ['contacts', 'Contacts', Contact],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => handleNav(id)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold h-full ${
              section === id ? 'text-[#7C1CFA] dark:text-violet-300' : 'text-[#8E81A4]'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Real-time WebRTC Call Overlay */}
      {activeCall && <CallOverlay session={activeCall} onClose={() => setActiveCall(null)} />}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-6 right-6 z-50 px-4 py-2.5 rounded-2xl text-xs font-semibold shadow-xl ${
            toast.type === 'error'
              ? 'bg-red-600 text-white'
              : 'clay-btn-purple'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
