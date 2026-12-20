import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Ban,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  FileText,
  Forward,
  Lock,
  MessageSquare,
  Mic,
  MoreHorizontal,
  MoreVertical,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  Reply,
  Search,
  Send,
  SlidersHorizontal,
  Smile,
  Star,
  Trash2,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatClock, formatFileSize, uploadFiles } from '../../lib/api.ts';
import { decryptFromPeer, encryptForPeer } from '../../lib/e2ee.ts';
import { harborSocket } from '../../lib/ws.ts';
import type { ChatMessage, Conversation, UserProfile } from '../../types/app.ts';
import {
  Avatar,
  ClayTilt,
  ClayToggle,
  EmptyState,
  HERO_3D_URL,
  MEDIA_SUCCULENT_3D_URL,
  Modal,
  SafeImage,
} from '../ui/Primitives.tsx';
import { VoiceMessagePlayer, VoiceRecorder } from '../VoiceRecorder.tsx';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '👋', '😊', '🎉', '🔥'];

export function MessagesView({
  me,
  initialConversationId,
  newChatNonce = 0,
  archivedOnly = false,
  onToggleArchived,
  onOpenProfile,
  onStartCall,
  onToast,
}: {
  me: UserProfile;
  initialConversationId?: number | null;
  newChatNonce?: number;
  archivedOnly?: boolean;
  onToggleArchived?: (archived: boolean) => void;
  onOpenProfile?: (username: string) => void;
  onStartCall: (targetUser: UserProfile, callType: 'audio' | 'video', conversationId: number) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialConversationId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups' | 'archived'>(archivedOnly ? 'archived' : 'all');
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [typingMap, setTypingMap] = useState<Record<number, string>>({});
  const [showInfo, setShowInfo] = useState(false);
  const [showAllMedia, setShowAllMedia] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPeople, setNewChatPeople] = useState<UserProfile[]>([]);
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [newGroupType, setNewGroupType] = useState<'group' | 'announcement' | 'community'>('group');
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setFilter(archivedOnly ? 'archived' : 'all');
  }, [archivedOnly]);

  const selectedConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const sharedAttachments = useMemo(
    () => messages.flatMap((m) => (m.deletedForEveryone ? [] : m.attachments)),
    [messages],
  );

  const loadConversations = async () => {
    try {
      const res = await apiFetch<{ conversations: Conversation[] }>('/api/conversations');
      setConversations(res.conversations);
      if (initialConversationId) {
        setSelectedId(initialConversationId);
      } else if (!selectedId && res.conversations.length && window.innerWidth >= 1024) {
        setSelectedId(res.conversations[0].id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load conversations', 'error');
    } finally {
      setLoadingList(false);
    }
  };

  const decryptMessageList = async (list: ChatMessage[], conv: Conversation | null) => {
    if (!conv || !conv.isEncrypted || !conv.peer?.publicKeyJwk) return list;
    const peerKey = conv.peer.publicKeyJwk;
    return Promise.all(
      list.map(async (m) => {
        if (m.isEncrypted && m.encryptionIv && m.body) {
          const dec = await decryptFromPeer(me.id, peerKey, m.body, m.encryptionIv);
          return { ...m, decryptedBody: dec ?? 'Encrypted message (key unavailable on this device)' };
        }
        return m;
      }),
    );
  };

  const loadMessages = async (convId: number, conv?: Conversation | null) => {
    setLoadingMsgs(true);
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(`/api/conversations/${convId}/messages`);
      const targetConv = conv ?? conversations.find((c) => c.id === convId) ?? null;
      const decrypted = await decryptMessageList(res.messages, targetConv);
      setMessages(decrypted);
      if (res.messages.length) {
        const lastId = res.messages[res.messages.length - 1].id;
        await apiFetch(`/api/conversations/${convId}/read`, {
          method: 'POST',
          body: JSON.stringify({ lastMessageId: lastId }),
        }).catch(() => {});
      }
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load messages', 'error');
    } finally {
      setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, [initialConversationId]);

  useEffect(() => {
    if (newChatNonce > 0) {
      openNewChat();
    }
  }, [newChatNonce]);

  useEffect(() => {
    if (selectedId) {
      const conv = conversations.find((c) => c.id === selectedId) ?? null;
      loadMessages(selectedId, conv);
      setText(conv?.membership.draftText ?? '');
      setReplyTo(null);
      setEditingMsg(null);
      setRecordingVoice(false);
    }
  }, [selectedId]);

  useEffect(() => {
    const offNew = harborSocket.on('message:new', async (raw) => {
      const incoming = raw as ChatMessage;
      loadConversations();
      if (incoming.conversationId === selectedId) {
        const target = conversations.find((c) => c.id === selectedId) ?? null;
        const [dec] = await decryptMessageList([incoming], target);
        setMessages((prev) => (prev.some((m) => m.id === dec.id) ? prev : [...prev, dec]));
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        if (incoming.senderId !== me.id) {
          apiFetch(`/api/conversations/${selectedId}/read`, {
            method: 'POST',
            body: JSON.stringify({ lastMessageId: incoming.id }),
          }).catch(() => {});
        }
      }
    });
    const offUpdated = harborSocket.on('message:updated', (raw) => {
      const updated = raw as Partial<ChatMessage> & { id: number };
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    });
    const offReactions = harborSocket.on('message:reactions', (raw) => {
      const data = raw as { messageId: number; reactions: ChatMessage['reactions'] };
      setMessages((prev) => prev.map((m) => (m.id === data.messageId ? { ...m, reactions: data.reactions } : m)));
    });
    const offRead = harborSocket.on('message:read', (raw) => {
      const data = raw as { conversationId: number; lastMessageId: number };
      if (data.conversationId === selectedId) {
        setMessages((prev) =>
          prev.map((m) => (m.senderId === me.id && m.id <= data.lastMessageId ? { ...m, deliveryStatus: 'read' } : m)),
        );
      }
    });
    const offTyping = harborSocket.on('typing:update', (raw) => {
      const data = raw as { conversationId: number; fullName: string; isTyping: boolean };
      setTypingMap((prev) => {
        const next = { ...prev };
        if (data.isTyping) next[data.conversationId] = `${data.fullName} is typing...`;
        else delete next[data.conversationId];
        return next;
      });
    });
    const offConv = harborSocket.on('conversation:updated', () => {
      loadConversations();
    });
    return () => {
      offNew();
      offUpdated();
      offReactions();
      offRead();
      offTyping();
      offConv();
    };
  }, [selectedId, conversations, me.id]);

  const handleTyping = (val: string) => {
    setText(val);
    if (!selectedId) return;
    harborSocket.send('typing', { conversationId: selectedId, isTyping: val.length > 0 });
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      harborSocket.send('typing', { conversationId: selectedId, isTyping: false });
    }, 2200);
  };

  const sendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedConv) return;
    const content = text.trim();
    if (!content) return;

    try {
      if (editingMsg) {
        await apiFetch(`/api/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: content }),
        });
        setEditingMsg(null);
        setText('');
        return;
      }

      let bodyToSend = content;
      let isEncrypted = false;
      let encryptionIv: string | undefined;

      if (selectedConv.isEncrypted && selectedConv.peer?.publicKeyJwk) {
        const encrypted = await encryptForPeer(me.id, selectedConv.peer.publicKeyJwk, content);
        if (encrypted) {
          bodyToSend = encrypted.ciphertext;
          isEncrypted = true;
          encryptionIv = encrypted.iv;
        }
      }

      const res = await apiFetch<{ message: ChatMessage }>(`/api/conversations/${selectedConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: bodyToSend,
          messageType: 'text',
          isEncrypted,
          encryptionIv,
          replyToMessageId: replyTo?.id ?? null,
        }),
      });
      const added: ChatMessage = { ...res.message, decryptedBody: isEncrypted ? content : undefined };
      setMessages((prev) => (prev.some((m) => m.id === added.id) ? prev : [...prev, added]));
      setText('');
      setReplyTo(null);
      setShowEmojiPicker(false);
      harborSocket.send('typing', { conversationId: selectedConv.id, isTyping: false });
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || !files.length || !selectedConv) return;
    setUploading(true);
    try {
      const uploaded = await uploadFiles(files);
      const first = uploaded[0];
      const msgType = first.category === 'image' ? 'image' : first.category === 'video' ? 'video' : first.category === 'voice' ? 'voice' : 'document';
      await apiFetch(`/api/conversations/${selectedConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: text.trim(),
          messageType: msgType,
          attachments: uploaded.map((u) => ({
            storedName: u.storedName,
            fileName: u.fileName,
            mimeType: u.mimeType,
            fileSize: u.fileSize,
          })),
        }),
      });
      setText('');
      onToast('Attachment sent');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSendVoice = async (blob: Blob, durationSeconds: number, waveform: number[]) => {
    if (!selectedConv) return;
    const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
    const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: blob.type || 'audio/webm' });
    try {
      const uploaded = await uploadFiles([file]);
      const item = uploaded[0];
      await apiFetch(`/api/conversations/${selectedConv.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: '',
          messageType: 'voice',
          attachments: [
            {
              storedName: item.storedName,
              fileName: item.fileName,
              mimeType: item.mimeType,
              fileSize: item.fileSize,
              durationSeconds,
              waveformJson: waveform,
            },
          ],
        }),
      });
      setRecordingVoice(false);
      onToast('Voice note sent');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send voice note', 'error');
    }
  };

  const openNewChat = async () => {
    setShowNewChat(true);
    setSelectedMemberIds([]);
    setNewGroupTitle('');
    try {
      const res = await apiFetch<{ users: UserProfile[] }>('/api/users/search');
      setNewChatPeople(res.users);
    } catch {
      setNewChatPeople([]);
    }
  };

  const startDirectChat = async (userId: number) => {
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      await loadConversations();
      setSelectedId(res.conversation.id);
      setShowNewChat(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not start conversation', 'error');
    }
  };

  const createGroup = async () => {
    try {
      const res = await apiFetch<{ conversation: Conversation }>('/api/conversations/group', {
        method: 'POST',
        body: JSON.stringify({
          title: newGroupTitle,
          type: newGroupType,
          memberIds: selectedMemberIds,
          isPublic: newGroupType === 'community',
        }),
      });
      await loadConversations();
      setSelectedId(res.conversation.id);
      setShowNewChat(false);
      onToast('Group created');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create group', 'error');
    }
  };

  const updatePref = async (convId: number, patch: Record<string, boolean>) => {
    await apiFetch(`/api/conversations/${convId}/prefs`, {
      method: 'POST',
      body: JSON.stringify(patch),
    });
    loadConversations();
  };

  const filteredConversations = conversations.filter((c) => {
    if (filter === 'archived' && !c.membership.isArchived) return false;
    if (filter !== 'archived' && c.membership.isArchived) return false;
    if (filter === 'unread' && c.unreadCount === 0) return false;
    if (filter === 'groups' && c.type === 'direct') return false;
    if (search.trim()) {
      const title = (c.type === 'direct' ? c.peer?.fullName : c.title) ?? '';
      return title.toLowerCase().includes(search.toLowerCase());
    }
    return true;
  });

  const pinnedMessages = messages.filter((m) => m.isPinned && !m.deletedForEveryone);

  const convTitle = (c: Conversation) =>
    c.type === 'direct' ? c.peer?.fullName || 'Direct chat' : c.title || 'Group chat';

  const blockPeer = async () => {
    if (!selectedConv?.peer) return;
    try {
      await apiFetch(`/api/block/${selectedConv.peer.id}`, { method: 'POST' });
      onToast('Contact blocked');
      loadConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not block contact', 'error');
    }
  };

  return (
    <div className="flex flex-1 gap-3.5 min-h-0 h-[calc(100vh-9.5rem)] lg:h-[calc(100vh-5.75rem)]">
      {/* Column 1: Recent Chats Panel */}
      <aside
        className={`${
          selectedId ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[272px] xl:w-[292px] flex-col clay-panel rounded-[26px] p-3.5 shrink-0 overflow-hidden`}
      >
        <div className="flex items-center justify-between px-1.5 mb-3">
          <h2 className="font-display text-[15px] font-bold text-[#211734] dark:text-white">
            {filter === 'archived' ? 'Archived Chats' : 'Recent Chats'}
          </h2>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-label="Filter chats"
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
              showFilters ? 'clay-active-nav' : 'text-[#7A6D92] hover:bg-violet-50 dark:hover:bg-[#231B36]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {showFilters && (
          <div className="mb-3 space-y-2 px-1">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E81A4] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name..."
                className="clay-pill-input w-full pl-8 pr-3 py-1.5 text-xs rounded-full outline-none"
              />
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {(['all', 'unread', 'groups', 'archived'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setFilter(tab);
                    onToggleArchived?.(tab === 'archived');
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-full capitalize transition-colors whitespace-nowrap ${
                    filter === tab ? 'clay-active-nav' : 'text-[#7A6D92] hover:bg-violet-50 dark:hover:bg-[#231B36]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 min-h-0">
          {loadingList ? (
            <div className="p-4 text-xs text-[#8E81A4] text-center">Loading conversations...</div>
          ) : !filteredConversations.length ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-xs text-[#7A6D92] dark:text-[#AFA2C8] leading-relaxed">
                {filter === 'archived'
                  ? 'No archived chats yet.'
                  : 'No conversations yet. Start a chat with a friend or create a group.'}
              </p>
              {filter !== 'archived' && (
                <button
                  type="button"
                  onClick={openNewChat}
                  className="clay-btn-purple px-4 py-2 rounded-full text-xs font-semibold"
                >
                  Start a chat
                </button>
              )}
            </div>
          ) : (
            filteredConversations.map((c) => {
              const active = selectedId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-all ${
                    active
                      ? 'clay-active-nav'
                      : 'hover:bg-[#F6F0FD] dark:hover:bg-[#221A34]'
                  }`}
                >
                  <Avatar
                    name={convTitle(c)}
                    src={c.type === 'direct' ? c.peer?.avatarUrl : c.avatarUrl}
                    size="md"
                    online={c.type === 'direct' ? c.peer?.isOnline : undefined}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold truncate flex items-center gap-1 text-[#211734] dark:text-white">
                        {convTitle(c)}
                        {c.isEncrypted && <Lock className="w-3 h-3 text-[#7C1CFA] shrink-0" />}
                        {c.membership.isPinned && <Pin className="w-3 h-3 text-[#8E81A4] shrink-0" />}
                        {c.membership.isMuted && <BellOff className="w-3 h-3 text-[#8E81A4] shrink-0" />}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-[#8E81A4] shrink-0">
                        {c.lastMessage ? formatClock(c.lastMessage.createdAt) : ''}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-[11.5px] text-[#6E6186] dark:text-[#AFA2C8] truncate">
                        {typingMap[c.id]
                          ? typingMap[c.id]
                          : c.lastMessage?.isEncrypted
                            ? 'Encrypted message'
                            : c.lastMessage?.messageType === 'voice'
                              ? 'Voice note'
                              : c.lastMessage?.body || 'No messages yet'}
                      </span>
                      {c.unreadCount > 0 && (
                        <span className="clay-badge-purple min-w-[19px] h-[19px] px-1.5 rounded-full text-[10px] font-bold font-mono tabular-nums flex items-center justify-center shrink-0">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            const nextArch = filter !== 'archived';
            setFilter(nextArch ? 'archived' : 'all');
            onToggleArchived?.(nextArch);
          }}
          className="clay-card clay-card-hover mt-3 w-full py-2.5 px-3 rounded-2xl text-xs font-semibold text-[#4B3D63] dark:text-[#D5C9EB] flex items-center justify-center gap-2 shrink-0"
        >
          <Archive className="w-3.5 h-3.5 text-[#7A6D92]" />
          {filter === 'archived' ? 'Back to Recent Chats' : 'View Archived Chats'}
        </button>
      </aside>

      {/* Column 2: Active Chat Thread */}
      <section
        className={`${
          selectedId ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col min-w-0 clay-panel rounded-[26px] overflow-hidden`}
      >
        {!selectedConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <ClayTilt intensity={10} className="mb-6">
              <img
                src={HERO_3D_URL}
                alt="WeChat 3D workspace"
                referrerPolicy="no-referrer"
                className="w-72 sm:w-80 rounded-[28px] object-cover shadow-lg shadow-violet-500/15"
              />
            </ClayTilt>
            <h3 className="font-display text-xl font-bold text-[#211734] dark:text-white mb-2">
              Select a conversation
            </h3>
            <p className="text-sm text-[#6E6186] dark:text-[#AFA2C8] max-w-sm mb-6 leading-relaxed">
              Send instant messages, voice notes, photos, and files — or launch audio and video calls right from any chat.
            </p>
            <button
              type="button"
              onClick={openNewChat}
              className="clay-btn-purple px-6 py-2.5 rounded-full text-sm font-semibold"
            >
              Start a conversation
            </button>
          </div>
        ) : (
          <>
            {/* Thread header */}
            <header className="px-5 py-3.5 border-b border-violet-100/70 dark:border-violet-500/15 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="lg:hidden text-xs font-semibold text-[#7C1CFA] shrink-0"
                >
                  Back
                </button>
                <Avatar
                  name={convTitle(selectedConv)}
                  src={selectedConv.type === 'direct' ? selectedConv.peer?.avatarUrl : selectedConv.avatarUrl}
                  size="md"
                  online={selectedConv.type === 'direct' ? selectedConv.peer?.isOnline : undefined}
                />
                <div className="min-w-0">
                  <div className="font-display text-[15px] font-bold truncate flex items-center gap-1.5 text-[#211734] dark:text-white">
                    {convTitle(selectedConv)}
                    {selectedConv.isEncrypted && (
                      <span className="text-[11px] font-medium text-[#7C1CFA] dark:text-violet-300 flex items-center gap-0.5 shrink-0">
                        <Lock className="w-3 h-3" /> E2EE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#7A6D92] dark:text-[#AFA2C8] truncate flex items-center gap-1.5">
                    {typingMap[selectedConv.id] ? (
                      <span className="text-[#7C1CFA] font-medium flex items-center gap-1.5">
                        {typingMap[selectedConv.id]}
                        <span className="inline-flex items-center gap-0.5 ml-0.5">
                          <span className="clay-typing-dot" />
                          <span className="clay-typing-dot" />
                          <span className="clay-typing-dot" />
                        </span>
                      </span>
                    ) : selectedConv.type === 'direct' ? (
                      <>
                        {selectedConv.peer?.isOnline && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                        )}
                        {selectedConv.peer?.isOnline ? 'Online' : 'Offline'}
                      </>
                    ) : (
                      `${selectedConv.memberCount} members · ${selectedConv.type}`
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedConv.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(selectedConv.peer!, 'audio', selectedConv.id)}
                      aria-label="Start audio call"
                      className="clay-btn-soft w-10 h-10 rounded-full flex items-center justify-center"
                    >
                      <Phone className="w-4 h-4 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(selectedConv.peer!, 'video', selectedConv.id)}
                      aria-label="Start video call"
                      className="clay-btn-soft w-10 h-10 rounded-full flex items-center justify-center"
                    >
                      <Video className="w-4 h-4 fill-current" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowInfo(true)}
                  aria-label="Conversation settings"
                  className="clay-card w-10 h-10 rounded-full flex items-center justify-center text-[#4B3D63] dark:text-[#D5C9EB]"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            </header>

            {pinnedMessages.length > 0 && (
              <div className="px-5 py-2 bg-[#F6F0FD] dark:bg-[#231B36] border-b border-violet-100/70 dark:border-violet-500/15 text-xs flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 text-[#7C1CFA] shrink-0" />
                <span className="truncate text-[#4B3D63] dark:text-violet-200">
                  Pinned: {pinnedMessages[pinnedMessages.length - 1].decryptedBody ?? pinnedMessages[pinnedMessages.length - 1].body}
                </span>
              </div>
            )}

            {/* Messages canvas */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 bg-gradient-to-b from-[#FAF7FE]/60 to-[#F6F1FC]/40 dark:from-[#161124]/60 dark:to-[#120E1D]/60">
              <div className="flex justify-center">
                <span className="clay-card px-4 py-1 rounded-full text-[11px] font-semibold text-[#6A5D80] dark:text-[#C5B8DD]">
                  Today
                </span>
              </div>

              {loadingMsgs ? (
                <div className="text-center text-xs text-[#8E81A4] py-8">Loading messages...</div>
              ) : !messages.length ? (
                <div className="text-center text-xs text-[#8E81A4] py-16">
                  {selectedConv.isEncrypted
                    ? 'End-to-end encryption is active. Say hello securely.'
                    : 'No messages yet. Say hello!'}
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === me.id;
                  const displayBody = msg.deletedForEveryone
                    ? 'This message was deleted'
                    : msg.decryptedBody ?? msg.body;
                  const replied = msg.replyToMessageId
                    ? messages.find((m) => m.id === msg.replyToMessageId)
                    : null;

                  return (
                    <div
                      key={msg.id}
                      className={`group flex flex-col ${isMine ? 'items-end clay-pop-in-right' : 'items-start clay-pop-in-left'}`}
                    >
                      <div className={`flex items-end gap-2.5 max-w-[88%] sm:max-w-[74%] ${isMine ? 'flex-row-reverse' : ''}`}>
                        <Avatar
                          name={isMine ? me.fullName : msg.sender.fullName}
                          src={isMine ? me.avatarUrl : msg.sender.avatarUrl}
                          size="sm"
                        />
                        <div
                          className={`rounded-[22px] px-4 py-3 text-[13.5px] leading-relaxed ${
                            isMine ? 'clay-bubble-out rounded-br-md' : 'clay-bubble-in rounded-bl-md'
                          }`}
                        >
                          {!isMine && selectedConv.type !== 'direct' && (
                            <div className="text-[11px] font-bold text-[#7C1CFA] dark:text-violet-300 mb-1">
                              {msg.sender.fullName}
                            </div>
                          )}
                          {replied && (
                            <div className="mb-2 px-3 py-1.5 rounded-xl bg-violet-500/10 text-xs opacity-85 truncate max-w-[260px]">
                              {replied.sender.fullName}: {replied.decryptedBody ?? replied.body}
                            </div>
                          )}

                          {msg.attachments.map((att) => {
                            if (att.mimeType.startsWith('audio/')) {
                              return (
                                <VoiceMessagePlayer
                                  key={att.id}
                                  url={att.url}
                                  durationSeconds={att.durationSeconds}
                                  waveform={att.waveformJson}
                                  fileName={att.fileName}
                                />
                              );
                            }
                            if (att.mimeType.startsWith('image/')) {
                              return (
                                <a key={att.id} href={att.url} target="_blank" rel="noreferrer" className="block mb-2">
                                  <SafeImage src={att.url} alt={att.fileName} className="rounded-2xl max-h-64 object-cover" />
                                </a>
                              );
                            }
                            if (att.mimeType.startsWith('video/')) {
                              return (
                                <video key={att.id} src={att.url} controls className="rounded-2xl max-h-64 mb-2 w-full" />
                              );
                            }
                            return (
                              <a
                                key={att.id}
                                href={`${att.url}?download=1`}
                                download={att.fileName}
                                className="flex items-center gap-2.5 p-2.5 rounded-xl mb-1.5 text-xs bg-violet-500/10"
                              >
                                <FileText className="w-4 h-4 text-[#7C1CFA] shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="font-semibold truncate">{att.fileName}</div>
                                  <div className="opacity-70 font-mono tabular-nums">{formatFileSize(att.fileSize)}</div>
                                </div>
                                <Download className="w-4 h-4 shrink-0" />
                              </a>
                            );
                          })}

                          {displayBody && (
                            <p className={`whitespace-pre-wrap break-words ${msg.deletedForEveryone ? 'italic opacity-65' : ''}`}>
                              {displayBody}
                            </p>
                          )}

                          <div
                            className={`flex items-center justify-end gap-1.5 mt-1.5 text-[10px] font-mono tabular-nums ${
                              isMine ? 'text-[#6A4C99] dark:text-violet-200' : 'text-[#9A8DB0]'
                            }`}
                          >
                            {msg.isEncrypted && <Lock className="w-2.5 h-2.5" />}
                            {msg.isStarred && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />}
                            {msg.isEdited && <span>edited</span>}
                            <span>{formatClock(msg.createdAt)}</span>
                            {isMine &&
                              (msg.deliveryStatus === 'read' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-[#7C1CFA] dark:text-violet-200" />
                              ) : msg.deliveryStatus === 'delivered' ? (
                                <CheckCheck className="w-3.5 h-3.5 opacity-75" />
                              ) : (
                                <Check className="w-3.5 h-3.5 opacity-75" />
                              ))}
                          </div>
                        </div>

                        {/* Hover actions */}
                        {!msg.deletedForEveryone && (
                          <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 clay-card rounded-xl p-1">
                            {QUICK_EMOJIS.slice(0, 3).map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/messages/${msg.id}/react`, {
                                    method: 'POST',
                                    body: JSON.stringify({ emoji: em }),
                                  });
                                }}
                                className="w-6 h-6 text-xs hover:bg-violet-50 dark:hover:bg-[#2E2248] rounded-lg"
                              >
                                {em}
                              </button>
                            ))}
                            <button type="button" onClick={() => setReplyTo(msg)} aria-label="Reply" className="w-6 h-6 flex items-center justify-center text-[#7A6D92] hover:text-[#7C1CFA] rounded-lg">
                              <Reply className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => setForwardMsg(msg)} aria-label="Forward" className="w-6 h-6 flex items-center justify-center text-[#7A6D92] hover:text-[#7C1CFA] rounded-lg">
                              <Forward className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await apiFetch<{ isStarred: boolean }>(`/api/messages/${msg.id}/star`, { method: 'POST' });
                                setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, isStarred: res.isStarred } : m)));
                              }}
                              aria-label="Star"
                              className="w-6 h-6 flex items-center justify-center text-[#7A6D92] hover:text-amber-500 rounded-lg"
                            >
                              <Star className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/messages/${msg.id}/pin`, { method: 'POST' });
                              }}
                              aria-label="Pin"
                              className="w-6 h-6 flex items-center justify-center text-[#7A6D92] hover:text-[#7C1CFA] rounded-lg"
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(displayBody);
                                onToast('Copied');
                              }}
                              aria-label="Copy"
                              className="w-6 h-6 flex items-center justify-center text-[#7A6D92] hover:text-[#7C1CFA] rounded-lg"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            {isMine && !msg.isEncrypted && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsg(msg);
                                  setText(msg.body);
                                }}
                                aria-label="Edit"
                                className="w-6 h-6 flex items-center justify-center text-[#7A6D92] hover:text-[#7C1CFA] rounded-lg"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/messages/${msg.id}?scope=${isMine ? 'everyone' : 'me'}`, { method: 'DELETE' });
                                if (!isMine) setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                              }}
                              aria-label="Delete"
                              className="w-6 h-6 flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {msg.reactions.length > 0 && (
                        <div className={`flex items-center gap-1 mt-1 ${isMine ? 'mr-12' : 'ml-12'}`}>
                          {Array.from(new Set(msg.reactions.map((r) => r.emoji))).map((em) => (
                            <span
                              key={em}
                              className="clay-card text-xs px-2 py-0.5 rounded-full font-mono tabular-nums"
                            >
                              {em} {msg.reactions.filter((r) => r.emoji === em).length}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Floating Composer Pill */}
            <footer className="relative p-3.5 bg-transparent shrink-0">
              {(replyTo || editingMsg) && (
                <div className="clay-card flex items-center justify-between px-4 py-2 mb-2 rounded-2xl text-xs">
                  <span className="truncate text-[#4B3D63] dark:text-violet-200">
                    {editingMsg ? 'Editing message' : `Replying to ${replyTo?.sender.fullName}: ${replyTo?.decryptedBody ?? replyTo?.body}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                    }}
                    className="text-[#8E81A4] hover:text-[#7C1CFA]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {showEmojiPicker && (
                <div className="clay-panel absolute bottom-20 right-5 z-20 p-2 rounded-2xl flex items-center gap-1">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setText((prev) => `${prev}${em}`);
                        setShowEmojiPicker(false);
                      }}
                      className="w-8 h-8 rounded-xl hover:bg-[#EFE6FD] dark:hover:bg-[#2E2248] text-base transition-transform hover:scale-110"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {recordingVoice ? (
                <VoiceRecorder onSend={handleSendVoice} onCancel={() => setRecordingVoice(false)} />
              ) : (
                <form onSubmit={sendMessage} className="clay-pill-input rounded-full p-1.5 flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files)}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach file"
                    className="clay-btn-purple w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecordingVoice(true)}
                    aria-label="Record voice note"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#7A6D92] hover:bg-violet-100/70 dark:hover:bg-[#2A2042] shrink-0"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => handleTyping(e.target.value)}
                    placeholder={
                      selectedConv.isEncrypted ? 'Write an encrypted message...' : 'Type a message...'
                    }
                    className="flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-[#9689AD] min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                    aria-label="Add emoji"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#7A6D92] hover:bg-violet-100/70 dark:hover:bg-[#2A2042] shrink-0"
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                  <button
                    type="submit"
                    disabled={!text.trim() && !uploading}
                    aria-label="Send message"
                    className="clay-btn-purple w-10 h-10 rounded-full flex items-center justify-center disabled:opacity-45 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              )}
            </footer>
          </>
        )}
      </section>

      {/* Column 3: Right 3D Contact Inspector Panel (matching reference screenshot!) */}
      {selectedConv && (
        <aside className="hidden xl:flex w-[272px] flex-col gap-3.5 shrink-0 overflow-y-auto pr-0.5">
          {/* 3D Profile Showcase Card */}
          <div className="clay-panel clay-enter-3d rounded-[26px] p-5 flex flex-col items-center text-center">
            <ClayTilt intensity={16} className="mb-3.5">
              <div className="relative flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="clay-orbit-ring pointer-events-none absolute -inset-3 rounded-full border-2 border-violet-400/45 border-dashed"
                />
                <div className="clay-3d-avatar-frame rounded-[30px] p-1.5 relative">
                  <Avatar
                    name={convTitle(selectedConv)}
                    src={selectedConv.type === 'direct' ? selectedConv.peer?.avatarUrl : selectedConv.avatarUrl}
                    size="2xl"
                    square
                    online={selectedConv.type === 'direct' ? selectedConv.peer?.isOnline : undefined}
                  />
                </div>
              </div>
            </ClayTilt>

            <h3 className="font-display text-lg font-bold text-[#211734] dark:text-white leading-snug">
              {convTitle(selectedConv)}
            </h3>
            <p className="text-xs text-[#7A6D92] dark:text-[#AFA2C8] mt-0.5 mb-4">
              {selectedConv.type === 'direct'
                ? selectedConv.peer?.isOnline
                  ? 'Online'
                  : 'Offline'
                : `${selectedConv.memberCount} members`}
            </p>

            <div className="grid grid-cols-4 gap-2 w-full">
              <button
                type="button"
                disabled={!selectedConv.peer}
                onClick={() => selectedConv.peer && onStartCall(selectedConv.peer, 'audio', selectedConv.id)}
                className="flex flex-col items-center gap-1.5 disabled:opacity-40"
              >
                <span className="clay-btn-soft w-10 h-10 rounded-full flex items-center justify-center">
                  <Phone className="w-4 h-4 fill-current" />
                </span>
                <span className="text-[10px] font-medium text-[#6A5D80] dark:text-[#AFA2C8] whitespace-nowrap">Audio</span>
              </button>
              <button
                type="button"
                disabled={!selectedConv.peer}
                onClick={() => selectedConv.peer && onStartCall(selectedConv.peer, 'video', selectedConv.id)}
                className="flex flex-col items-center gap-1.5 disabled:opacity-40"
              >
                <span className="clay-btn-soft w-10 h-10 rounded-full flex items-center justify-center">
                  <Video className="w-4 h-4 fill-current" />
                </span>
                <span className="text-[10px] font-medium text-[#6A5D80] dark:text-[#AFA2C8] whitespace-nowrap">Video</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedConv.peer?.username && onOpenProfile) onOpenProfile(selectedConv.peer.username);
                  else setShowInfo(true);
                }}
                className="flex flex-col items-center gap-1.5"
              >
                <span className="clay-btn-soft w-10 h-10 rounded-full flex items-center justify-center">
                  <User className="w-4 h-4 fill-current" />
                </span>
                <span className="text-[10px] font-medium text-[#6A5D80] dark:text-[#AFA2C8] whitespace-nowrap">Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setShowInfo(true)}
                className="flex flex-col items-center gap-1.5"
              >
                <span className="clay-card w-10 h-10 rounded-full flex items-center justify-center text-[#5E5078] dark:text-[#C5B8DD]">
                  <MoreHorizontal className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-medium text-[#6A5D80] dark:text-[#AFA2C8] whitespace-nowrap">More</span>
              </button>
            </div>
          </div>

          {/* About Card */}
          <div className="clay-panel rounded-[24px] p-4 space-y-1.5">
            <h4 className="font-display text-xs font-bold text-[#211734] dark:text-white">About</h4>
            <p className="text-xs text-[#6E6186] dark:text-[#AFA2C8] leading-relaxed">
              {selectedConv.type === 'direct'
                ? selectedConv.peer?.bio || `Connected on WeChat as @${selectedConv.peer?.username || 'member'}.`
                : selectedConv.description || `${selectedConv.memberCount} member ${selectedConv.type}.`}
            </p>
          </div>

          {/* Shared Media Card */}
          <div className="clay-panel rounded-[24px] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-xs font-bold text-[#211734] dark:text-white">Shared Media</h4>
              <button
                type="button"
                onClick={() => setShowAllMedia(true)}
                className="text-[11px] font-semibold text-[#7C1CFA] dark:text-violet-300 hover:underline"
              >
                See All
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {sharedAttachments.length > 0 ? (
                sharedAttachments.slice(0, 3).map((att) =>
                  att.mimeType.startsWith('image/') ? (
                    <a key={att.id} href={att.url} target="_blank" rel="noreferrer" className="aspect-square rounded-2xl overflow-hidden clay-card">
                      <SafeImage src={att.url} alt={att.fileName} className="w-full h-full object-cover" />
                    </a>
                  ) : (
                    <a
                      key={att.id}
                      href={`${att.url}?download=1`}
                      className="aspect-square rounded-2xl clay-btn-purple flex flex-col items-center justify-center text-[9px] font-bold"
                    >
                      <FileText className="w-4 h-4 mb-0.5" />
                      {att.fileName.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'}
                    </a>
                  ),
                )
              ) : (
                <>
                  <div className="aspect-square rounded-2xl overflow-hidden clay-card">
                    <img src={HERO_3D_URL} alt="Shared scene preview" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="aspect-square rounded-2xl clay-btn-purple flex flex-col items-center justify-center text-[10px] font-bold">
                    <FileText className="w-4 h-4 mb-0.5" />
                    PDF
                  </div>
                  <div className="aspect-square rounded-2xl overflow-hidden clay-card">
                    <img src={MEDIA_SUCCULENT_3D_URL} alt="3D potted succulent" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowAllMedia(true)}
                className="aspect-square rounded-2xl bg-[#EFE9F6] dark:bg-[#271F3A] flex items-center justify-center text-xs font-bold text-[#6A5D80] dark:text-[#C5B8DD]"
              >
                {sharedAttachments.length > 3 ? `+${sharedAttachments.length - 3}` : '+0'}
              </button>
            </div>
          </div>

          {/* Settings Card with 3D Clay Toggle Switches */}
          <div className="clay-panel rounded-[24px] p-4 space-y-3">
            <h4 className="font-display text-xs font-bold text-[#211734] dark:text-white">Settings</h4>
            <div className="flex items-center justify-between text-xs text-[#4B3D63] dark:text-[#D5C9EB]">
              <span className="flex items-center gap-2 font-medium">
                <BellOff className="w-4 h-4 text-[#8E81A4]" />
                Mute Notifications
              </span>
              <ClayToggle
                checked={selectedConv.membership.isMuted}
                onChange={(next) => updatePref(selectedConv.id, { isMuted: next })}
                label="Mute notifications"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[#4B3D63] dark:text-[#D5C9EB]">
              <span className="flex items-center gap-2 font-medium">
                <Pin className="w-4 h-4 text-[#8E81A4]" />
                Pin Chat
              </span>
              <ClayToggle
                checked={selectedConv.membership.isPinned}
                onChange={(next) => updatePref(selectedConv.id, { isPinned: next })}
                label="Pin chat"
              />
            </div>
            {selectedConv.peer ? (
              <button
                type="button"
                onClick={blockPeer}
                className="w-full pt-1 flex items-center gap-2 text-xs font-semibold text-red-500 hover:text-red-600 transition-colors"
              >
                <Ban className="w-4 h-4" />
                Block Contact
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/conversations/${selectedConv.id}/leave`, { method: 'POST' });
                  setSelectedId(null);
                  loadConversations();
                  onToast('Left group');
                }}
                className="w-full pt-1 flex items-center gap-2 text-xs font-semibold text-red-500 hover:text-red-600 transition-colors"
              >
                <Ban className="w-4 h-4" />
                Leave Group
              </button>
            )}
          </div>
        </aside>
      )}

      {/* New Chat / Group Modal */}
      <Modal open={showNewChat} title="New conversation" onClose={() => setShowNewChat(false)}>
        <div className="space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-[#7A6D92] mb-2">Direct message</h3>
            {!newChatPeople.length ? (
              <p className="text-xs text-[#8E81A4]">
                No other registered users found yet. Share your invitation link from Contacts to invite someone.
              </p>
            ) : (
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {newChatPeople.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => startDirectChat(u.id)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[#F3ECFB] dark:hover:bg-[#261D3B] text-left"
                  >
                    <Avatar name={u.fullName} src={u.avatarUrl} size="sm" online={u.isOnline} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{u.fullName}</div>
                      <div className="text-xs text-[#8E81A4]">@{u.username}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-violet-100 dark:border-violet-500/15 pt-4 space-y-3">
            <h3 className="text-xs font-semibold text-[#7A6D92] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Create group or community
            </h3>
            <input
              type="text"
              value={newGroupTitle}
              onChange={(e) => setNewGroupTitle(e.target.value)}
              placeholder="Group name"
              className="clay-pill-input w-full px-4 py-2 text-sm rounded-2xl outline-none"
            />
            <select
              value={newGroupType}
              onChange={(e) => setNewGroupType(e.target.value as 'group' | 'announcement' | 'community')}
              className="clay-pill-input w-full px-4 py-2 text-sm rounded-2xl outline-none"
            >
              <option value="group">Group chat</option>
              <option value="announcement">Announcement-only channel</option>
              <option value="community">Public community</option>
            </select>
            {newChatPeople.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {newChatPeople.map((u) => {
                  const picked = selectedMemberIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() =>
                        setSelectedMemberIds((prev) =>
                          picked ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                        )
                      }
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                        picked ? 'clay-btn-purple' : 'clay-card text-[#5E5078] dark:text-[#C5B8DD]'
                      }`}
                    >
                      {u.fullName}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              disabled={newGroupTitle.trim().length < 2}
              onClick={createGroup}
              className="clay-btn-purple w-full py-2.5 rounded-full text-sm font-semibold disabled:opacity-45"
            >
              Create {newGroupType}
            </button>
          </div>
        </div>
      </Modal>

      {/* Shared Media Modal */}
      <Modal open={showAllMedia} title="Shared media & files" onClose={() => setShowAllMedia(false)}>
        {!sharedAttachments.length ? (
          <p className="text-sm text-[#7A6D92] text-center py-6">
            No files or photos have been shared in this conversation yet.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {sharedAttachments.map((att) =>
              att.mimeType.startsWith('image/') ? (
                <a key={att.id} href={att.url} target="_blank" rel="noreferrer" className="aspect-square rounded-2xl overflow-hidden clay-card">
                  <SafeImage src={att.url} alt={att.fileName} className="w-full h-full object-cover" />
                </a>
              ) : (
                <a key={att.id} href={`${att.url}?download=1`} className="p-3 rounded-2xl clay-card text-xs flex flex-col justify-between gap-2">
                  <FileText className="w-5 h-5 text-[#7C1CFA]" />
                  <span className="font-semibold truncate">{att.fileName}</span>
                </a>
              ),
            )}
          </div>
        )}
      </Modal>

      {/* Conversation Info / Settings Modal */}
      {selectedConv && (
        <Modal open={showInfo} title="Conversation settings" onClose={() => setShowInfo(false)}>
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3">
              <Avatar
                name={convTitle(selectedConv)}
                src={selectedConv.type === 'direct' ? selectedConv.peer?.avatarUrl : selectedConv.avatarUrl}
                size="lg"
              />
              <div>
                <div className="font-bold text-base">{convTitle(selectedConv)}</div>
                <div className="text-xs text-[#7A6D92] capitalize">
                  {selectedConv.type} · {selectedConv.memberCount} members
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => updatePref(selectedConv.id, { isPinned: !selectedConv.membership.isPinned })}
                className="clay-btn-soft px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
              >
                <Pin className="w-3.5 h-3.5" />
                {selectedConv.membership.isPinned ? 'Unpin' : 'Pin chat'}
              </button>
              <button
                type="button"
                onClick={() => updatePref(selectedConv.id, { isMuted: !selectedConv.membership.isMuted })}
                className="clay-btn-soft px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
              >
                <BellOff className="w-3.5 h-3.5" />
                {selectedConv.membership.isMuted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => updatePref(selectedConv.id, { isArchived: !selectedConv.membership.isArchived })}
                className="clay-btn-soft px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5" />
                {selectedConv.membership.isArchived ? 'Unarchive' : 'Archive'}
              </button>
            </div>

            {selectedConv.type === 'direct' && (
              <div className="clay-card p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#7C1CFA]" />
                    End-to-end encryption
                  </span>
                  <ClayToggle
                    checked={selectedConv.isEncrypted}
                    onChange={async () => {
                      await apiFetch(`/api/conversations/${selectedConv.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isEncrypted: !selectedConv.isEncrypted }),
                      });
                      loadConversations();
                    }}
                    label="Toggle end-to-end encryption"
                  />
                </div>
                <p className="text-[11px] text-[#7A6D92]">
                  Keys stay on your browser. Server only stores ciphertext for encrypted messages.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#8E81A4]" />
                Disappearing messages timer
              </label>
              <select
                value={selectedConv.disappearAfterSeconds ?? 0}
                onChange={async (e) => {
                  const val = Number(e.target.value);
                  await apiFetch(`/api/conversations/${selectedConv.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ disappearAfterSeconds: val > 0 ? val : null }),
                  });
                  loadConversations();
                  onToast('Message timer updated');
                }}
                className="clay-pill-input w-full px-4 py-2 text-xs rounded-2xl outline-none"
              >
                <option value={0}>Off</option>
                <option value={3600}>1 hour</option>
                <option value={86400}>24 hours</option>
                <option value={604800}>7 days</option>
              </select>
            </div>

            {selectedConv.inviteCode && selectedConv.type !== 'direct' && (
              <div className="clay-card p-3.5 rounded-2xl space-y-2">
                <div className="text-xs font-semibold">Group invitation code</div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-1.5 rounded-xl bg-[#F4EEFA] dark:bg-[#141020] text-xs font-mono">
                    {selectedConv.inviteCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(selectedConv.inviteCode || '');
                      onToast('Invite code copied');
                    }}
                    className="clay-btn-purple px-3.5 py-1.5 rounded-full text-xs font-semibold"
                  >
                    Copy
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-bold text-[#7A6D92]">Members</div>
              {selectedConv.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-1">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={m.fullName} src={m.avatarUrl} size="xs" online={m.isOnline} />
                    <span className="text-xs font-semibold">{m.fullName}</span>
                  </div>
                  <span className="text-[11px] text-[#8E81A4] capitalize">{m.memberRole}</span>
                </div>
              ))}
            </div>

            {selectedConv.type !== 'direct' && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/conversations/${selectedConv.id}/leave`, { method: 'POST' });
                  setShowInfo(false);
                  setSelectedId(null);
                  loadConversations();
                  onToast('Left group');
                }}
                className="w-full py-2.5 rounded-full border border-red-200 dark:border-red-900 text-red-600 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                Leave group
              </button>
            )}
          </div>
        </Modal>
      )}

      {/* Forward Message Modal */}
      <Modal open={Boolean(forwardMsg)} title="Forward message" onClose={() => setForwardMsg(null)}>
        <div className="space-y-2">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={async () => {
                if (!forwardMsg) return;
                await apiFetch(`/api/messages/${forwardMsg.id}/forward`, {
                  method: 'POST',
                  body: JSON.stringify({ conversationId: c.id }),
                });
                setForwardMsg(null);
                onToast('Message forwarded');
              }}
              className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-[#F3ECFB] dark:hover:bg-[#261D3B] text-left text-sm"
            >
              <Avatar name={convTitle(c)} src={c.type === 'direct' ? c.peer?.avatarUrl : c.avatarUrl} size="sm" />
              <span className="font-semibold truncate">{convTitle(c)}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
