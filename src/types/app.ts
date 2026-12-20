export type UserRole = 'user' | 'moderator' | 'admin' | 'super_admin';

export interface UserPrivacySettings {
  phoneVisibility: 'public' | 'friends' | 'private';
  emailVisibility: 'public' | 'friends' | 'private';
  birthdayVisibility: 'public' | 'friends' | 'private';
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  allowSearchByPhone: boolean;
  allowReadReceipts: boolean;
}

export interface NotificationPreferences {
  messages: boolean;
  calls: boolean;
  friendRequests: boolean;
  postsAndComments: boolean;
  groups: boolean;
  stories: boolean;
  emailDigest: boolean;
  browserPush: boolean;
}

export interface UserProfile {
  id: number;
  fullName: string;
  username: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  gender?: string | null;
  authProvider?: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string;
  location: string;
  website: string;
  role: UserRole;
  isVerified: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  twoFactorEnabled?: boolean;
  inviteCode?: string;
  publicKeyJwk?: Record<string, unknown> | null;
  privacySettings?: UserPrivacySettings;
  notificationPrefs?: NotificationPreferences;
  themePreference?: string;
  isOnline: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  isFriend?: boolean;
  isFollowing?: boolean;
  outgoingRequestId?: number | null;
  incomingRequestId?: number | null;
  memberRole?: string;
}

export interface UploadedFile {
  storedName: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  category: 'image' | 'video' | 'voice' | 'document';
  url: string;
}

export interface MessageAttachment {
  id: number;
  messageId: number;
  fileName: string;
  storedName: string;
  mimeType: string;
  fileSize: number;
  durationSeconds: number | null;
  waveformJson: number[] | null;
  url: string;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  replyToMessageId: number | null;
  forwardedFromId: number | null;
  body: string;
  messageType: 'text' | 'voice' | 'image' | 'video' | 'document' | 'system';
  isEncrypted: boolean;
  encryptionIv: string | null;
  isPinned: boolean;
  isEdited: boolean;
  deletedForEveryone: boolean;
  expiresAt: string | null;
  createdAt: string;
  sender: UserProfile;
  attachments: MessageAttachment[];
  reactions: Array<{ id: number; messageId: number; userId: number; emoji: string }>;
  deliveryStatus: 'sent' | 'delivered' | 'read';
  isStarred: boolean;
  decryptedBody?: string;
}

export interface Conversation {
  id: number;
  type: 'direct' | 'group' | 'announcement' | 'community';
  title: string | null;
  description: string;
  avatarUrl: string | null;
  isEncrypted: boolean;
  disappearAfterSeconds: number | null;
  inviteCode: string | null;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  membership: {
    role: string;
    isPinned: boolean;
    isMuted: boolean;
    isArchived: boolean;
    draftText: string;
    lastReadMessageId: number | null;
  };
  members: UserProfile[];
  peer: UserProfile | null;
  memberCount: number;
  lastMessage: {
    id: number;
    senderId: number;
    body: string;
    messageType: string;
    isEncrypted: boolean;
    createdAt: string;
  } | null;
  unreadCount: number;
}

export interface MediaItem {
  url: string;
  fileName: string;
  mimeType: string;
  type: 'image' | 'video' | 'document';
}

export interface FeedPost {
  id: number;
  authorId: number;
  groupId: number | null;
  body: string;
  mediaJson: MediaItem[];
  linkUrl: string | null;
  location: string | null;
  visibility: 'public' | 'friends' | 'private';
  isRepost: boolean;
  isEdited: boolean;
  createdAt: string;
  author: UserProfile;
  reactionCounts: Record<string, number>;
  reactionTotal: number;
  myReaction: string | null;
  commentCount: number;
  isSaved: boolean;
}

export interface StoryItem {
  id: number;
  authorId: number;
  mediaType: 'image' | 'video' | 'text';
  mediaUrl: string | null;
  textContent: string;
  bgGradient: string;
  privacy: string;
  isHighlight: boolean;
  expiresAt: string;
  createdAt: string;
  author: UserProfile;
  viewerCount: number;
  viewedByMe: boolean;
  viewers: Array<{ viewerId: number; fullName: string; reaction: string | null; viewedAt: string }>;
}

export interface ReelItem {
  id: number;
  creatorId: number;
  videoUrl: string;
  caption: string;
  hashtags: string;
  viewsCount: number;
  createdAt: string;
  creator: UserProfile;
  likesCount: number;
  likedByMe: boolean;
  commentsCount: number;
  isSaved: boolean;
}

export interface CallRecord {
  id: number;
  conversationId: number | null;
  callerId: number;
  callType: 'audio' | 'video';
  isGroup: boolean;
  status: string;
  durationSeconds: number;
  createdAt: string;
  caller: UserProfile;
  participants: Array<{ status: string; user: UserProfile }>;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: number | null;
  isRead: boolean;
  createdAt: string;
  actor: UserProfile | null;
}

export interface EventItem {
  id: number;
  organizerId: number;
  title: string;
  description: string;
  coverUrl: string | null;
  location: string;
  startsAt: string;
  isLiveEvent: boolean;
  organizer: UserProfile;
  goingCount: number;
  interestedCount: number;
  myStatus: string | null;
}

export interface MarketplaceListing {
  id: number;
  sellerId: number;
  title: string;
  description: string;
  priceCents: number;
  currency: string;
  category: string;
  location: string;
  imagesJson: string[];
  status: string;
  createdAt: string;
  seller: UserProfile;
  isSaved: boolean;
}

export interface PageItem {
  id: number;
  ownerId: number;
  name: string;
  handle: string;
  category: string;
  description: string;
  coverUrl: string | null;
  isVerified: boolean;
  owner: UserProfile;
  followersCount: number;
  isFollowing: boolean;
}

export interface LiveStreamItem {
  id: number;
  hostId: number;
  title: string;
  description: string;
  status: 'scheduled' | 'live' | 'ended';
  scheduledFor: string | null;
  startedAt: string | null;
  viewerCount: number;
  createdAt: string;
  host: UserProfile;
}

export type NavSection =
  | 'home'
  | 'feed'
  | 'messages'
  | 'contacts'
  | 'calls'
  | 'stories'
  | 'reels'
  | 'groups'
  | 'notifications'
  | 'friends'
  | 'events'
  | 'marketplace'
  | 'saved'
  | 'profile'
  | 'settings'
  | 'search'
  | 'admin';

export interface ActiveCallSession {
  callId: number;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  remoteUser: UserProfile;
  conversationId?: number | null;
}
