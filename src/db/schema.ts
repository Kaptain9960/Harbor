import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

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

export const defaultPrivacySettings: UserPrivacySettings = {
  phoneVisibility: 'friends',
  emailVisibility: 'private',
  birthdayVisibility: 'friends',
  showOnlineStatus: true,
  showLastSeen: true,
  allowSearchByPhone: true,
  allowReadReceipts: true,
};

export const defaultNotificationPrefs: NotificationPreferences = {
  messages: true,
  calls: true,
  friendRequests: true,
  postsAndComments: true,
  groups: true,
  stories: true,
  emailDigest: true,
  browserPush: true,
};

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    fullName: text('full_name').notNull(),
    username: text('username').notNull().unique(),
    email: text('email').notNull().unique(),
    phone: text('phone').unique(),
    dateOfBirth: text('date_of_birth'),
    gender: text('gender'),
    passwordHash: text('password_hash'),
    authProvider: text('auth_provider').notNull().default('password'),
    avatarUrl: text('avatar_url'),
    coverUrl: text('cover_url'),
    bio: text('bio').notNull().default(''),
    location: text('location').notNull().default(''),
    website: text('website').notNull().default(''),
    role: text('role').$type<UserRole>().notNull().default('user'),
    isVerified: boolean('is_verified').notNull().default(false),
    isSuspended: boolean('is_suspended').notNull().default(false),
    isBanned: boolean('is_banned').notNull().default(false),
    emailVerified: boolean('email_verified').notNull().default(false),
    phoneVerified: boolean('phone_verified').notNull().default(false),
    twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
    twoFactorSecret: text('two_factor_secret'),
    inviteCode: text('invite_code').notNull().unique(),
    invitedByUserId: integer('invited_by_user_id'),
    publicKeyJwk: jsonb('public_key_jwk').$type<Record<string, unknown> | null>(),
    privacySettings: jsonb('privacy_settings')
      .$type<UserPrivacySettings>()
      .notNull()
      .default(defaultPrivacySettings),
    notificationPrefs: jsonb('notification_prefs')
      .$type<NotificationPreferences>()
      .notNull()
      .default(defaultNotificationPrefs),
    themePreference: text('theme_preference').notNull().default('system'),
    isOnline: boolean('is_online').notNull().default(false),
    lastSeenAt: timestamp('last_seen_at').defaultNow(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('users_email_idx').on(t.email),
    index('users_username_idx').on(t.username),
    index('users_invite_code_idx').on(t.inviteCode),
  ],
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    deviceLabel: text('device_label').notNull().default('Web browser'),
    userAgent: text('user_agent').notNull().default(''),
    ipAddress: text('ip_address').notNull().default(''),
    lastActiveAt: timestamp('last_active_at').notNull().defaultNow(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('user_sessions_user_idx').on(t.userId)],
);

export const otpCodes = pgTable('otp_codes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  target: text('target').notNull(),
  purpose: text('purpose').notNull(), // email_verify | phone_verify | password_reset
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const friendRequests = pgTable(
  'friend_requests',
  {
    id: serial('id').primaryKey(),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    receiverId: integer('receiver_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // pending | accepted | rejected | cancelled
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('friend_requests_receiver_idx').on(t.receiverId),
    index('friend_requests_sender_idx').on(t.senderId),
  ],
);

export const friendships = pgTable(
  'friendships',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    friendId: integer('friend_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('friendships_pair_uq').on(t.userId, t.friendId)],
);

export const followers = pgTable(
  'followers',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('followers_pair_uq').on(t.followerId, t.followingId)],
);

export const blocks = pgTable(
  'blocks',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    blockedId: integer('blocked_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('blocks_pair_uq').on(t.blockerId, t.blockedId)],
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    type: text('type').notNull().default('direct'), // direct | group | announcement | community
    title: text('title'),
    description: text('description').notNull().default(''),
    avatarUrl: text('avatar_url'),
    isEncrypted: boolean('is_encrypted').notNull().default(false),
    disappearAfterSeconds: integer('disappear_after_seconds'),
    inviteCode: text('invite_code').unique(),
    inviteExpiresAt: timestamp('invite_expires_at'),
    inviteMaxUses: integer('invite_max_uses'),
    inviteUses: integer('invite_uses').notNull().default(0),
    parentCommunityId: integer('parent_community_id'),
    isPublic: boolean('is_public').notNull().default(false),
    createdById: integer('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [index('conversations_type_idx').on(t.type)],
);

export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // owner | admin | moderator | member
    isPinned: boolean('is_pinned').notNull().default(false),
    isMuted: boolean('is_muted').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    draftText: text('draft_text').notNull().default(''),
    lastReadMessageId: integer('last_read_message_id'),
    joinedAt: timestamp('joined_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('conv_members_pair_uq').on(t.conversationId, t.userId),
    index('conv_members_user_idx').on(t.userId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'set null' })
      .notNull(),
    replyToMessageId: integer('reply_to_message_id'),
    forwardedFromId: integer('forwarded_from_id'),
    body: text('body').notNull().default(''),
    messageType: text('message_type').notNull().default('text'), // text | voice | image | video | document | system
    isEncrypted: boolean('is_encrypted').notNull().default(false),
    encryptionIv: text('encryption_iv'),
    isPinned: boolean('is_pinned').notNull().default(false),
    isEdited: boolean('is_edited').notNull().default(false),
    editedAt: timestamp('edited_at'),
    deletedForEveryone: boolean('deleted_for_everyone').notNull().default(false),
    deletedAt: timestamp('deleted_at'),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('messages_conv_created_idx').on(t.conversationId, t.createdAt),
    index('messages_sender_idx').on(t.senderId),
  ],
);

export const messageAttachments = pgTable(
  'message_attachments',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    fileName: text('file_name').notNull(),
    storedName: text('stored_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull(),
    durationSeconds: integer('duration_seconds'),
    waveformJson: jsonb('waveform_json').$type<number[] | null>(),
    downloadAllowed: boolean('download_allowed').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('message_attachments_msg_idx').on(t.messageId)],
);

export const messageReactions = pgTable(
  'message_reactions',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('msg_reactions_uq').on(t.messageId, t.userId, t.emoji)],
);

export const messageReceipts = pgTable(
  'message_receipts',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('delivered'), // delivered | read
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('msg_receipts_uq').on(t.messageId, t.userId)],
);

export const messageHidden = pgTable(
  'message_hidden',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('msg_hidden_uq').on(t.messageId, t.userId)],
);

export const messageStars = pgTable(
  'message_stars',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('msg_stars_uq').on(t.messageId, t.userId)],
);

export const calls = pgTable(
  'calls',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    callerId: integer('caller_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    callType: text('call_type').notNull().default('audio'), // audio | video
    isGroup: boolean('is_group').notNull().default(false),
    status: text('status').notNull().default('ringing'), // ringing | active | ended | missed | rejected
    startedAt: timestamp('started_at'),
    endedAt: timestamp('ended_at'),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('calls_caller_idx').on(t.callerId)],
);

export const callParticipants = pgTable(
  'call_participants',
  {
    id: serial('id').primaryKey(),
    callId: integer('call_id')
      .references(() => calls.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('invited'), // invited | joined | left | declined
    joinedAt: timestamp('joined_at'),
    leftAt: timestamp('left_at'),
  },
  (t) => [uniqueIndex('call_participants_uq').on(t.callId, t.userId)],
);

export interface MediaItem {
  url: string;
  fileName: string;
  mimeType: string;
  type: 'image' | 'video' | 'document';
}

export const posts = pgTable(
  'posts',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    groupId: integer('group_id').references(() => conversations.id, { onDelete: 'set null' }),
    body: text('body').notNull().default(''),
    mediaJson: jsonb('media_json').$type<MediaItem[]>().notNull().default([]),
    linkUrl: text('link_url'),
    location: text('location'),
    visibility: text('visibility').notNull().default('public'), // public | friends | private
    isRepost: boolean('is_repost').notNull().default(false),
    originalPostId: integer('original_post_id'),
    isEdited: boolean('is_edited').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [index('posts_author_idx').on(t.authorId), index('posts_created_idx').on(t.createdAt)],
);

export const postReactions = pgTable(
  'post_reactions',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reaction: text('reaction').notNull().default('like'), // like | love | care | haha | wow | sad | angry
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('post_reactions_uq').on(t.postId, t.userId)],
);

export const comments = pgTable(
  'comments',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    parentCommentId: integer('parent_comment_id'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [index('comments_post_idx').on(t.postId)],
);

export const savedItems = pgTable(
  'saved_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemType: text('item_type').notNull(), // post | reel | listing
    itemId: integer('item_id').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('saved_items_uq').on(t.userId, t.itemType, t.itemId)],
);

export const stories = pgTable(
  'stories',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    mediaType: text('media_type').notNull().default('text'), // image | video | text
    mediaUrl: text('media_url'),
    textContent: text('text_content').notNull().default(''),
    bgGradient: text('bg_gradient').notNull().default('from-teal-700 to-slate-900'),
    privacy: text('privacy').notNull().default('public'), // public | friends
    isHighlight: boolean('is_highlight').notNull().default(false),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('stories_expires_idx').on(t.expiresAt)],
);

export const storyViews = pgTable(
  'story_views',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id')
      .references(() => stories.id, { onDelete: 'cascade' })
      .notNull(),
    viewerId: integer('viewer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reaction: text('reaction'),
    viewedAt: timestamp('viewed_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('story_views_uq').on(t.storyId, t.viewerId)],
);

export const reels = pgTable(
  'reels',
  {
    id: serial('id').primaryKey(),
    creatorId: integer('creator_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    videoUrl: text('video_url').notNull(),
    caption: text('caption').notNull().default(''),
    hashtags: text('hashtags').notNull().default(''),
    viewsCount: integer('views_count').notNull().default(0),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('reels_creator_idx').on(t.creatorId)],
);

export const reelLikes = pgTable(
  'reel_likes',
  {
    id: serial('id').primaryKey(),
    reelId: integer('reel_id')
      .references(() => reels.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('reel_likes_uq').on(t.reelId, t.userId)],
);

export const reelComments = pgTable('reel_comments', {
  id: serial('id').primaryKey(),
  reelId: integer('reel_id')
    .references(() => reels.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const events = pgTable('events', {
  id: serial('id').primaryKey(),
  organizerId: integer('organizer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  coverUrl: text('cover_url'),
  location: text('location').notNull().default('Online'),
  startsAt: timestamp('starts_at').notNull(),
  endsAt: timestamp('ends_at'),
  isLiveEvent: boolean('is_live_event').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const eventRsvps = pgTable(
  'event_rsvps',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .references(() => events.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('going'), // going | interested | declined
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('event_rsvps_uq').on(t.eventId, t.userId)],
);

export const marketplaceListings = pgTable('marketplace_listings', {
  id: serial('id').primaryKey(),
  sellerId: integer('seller_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  priceCents: integer('price_cents').notNull(),
  currency: text('currency').notNull().default('USD'),
  category: text('category').notNull().default('General'),
  location: text('location').notNull().default(''),
  imagesJson: jsonb('images_json').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('active'), // active | sold | removed
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pages = pgTable('pages', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  handle: text('handle').notNull().unique(),
  category: text('category').notNull().default('Community'),
  description: text('description').notNull().default(''),
  coverUrl: text('cover_url'),
  avatarUrl: text('avatar_url'),
  isVerified: boolean('is_verified').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const pageFollowers = pgTable(
  'page_followers',
  {
    id: serial('id').primaryKey(),
    pageId: integer('page_id')
      .references(() => pages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('page_followers_uq').on(t.pageId, t.userId)],
);

export const liveStreams = pgTable('live_streams', {
  id: serial('id').primaryKey(),
  hostId: integer('host_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('live'), // scheduled | live | ended
  scheduledFor: timestamp('scheduled_for'),
  startedAt: timestamp('started_at').defaultNow(),
  endedAt: timestamp('ended_at'),
  viewerCount: integer('viewer_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const liveComments = pgTable('live_comments', {
  id: serial('id').primaryKey(),
  streamId: integer('stream_id')
    .references(() => liveStreams.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull().default(''),
  reaction: text('reaction'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('notifications_user_read_idx').on(t.userId, t.isRead)],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | reviewed | resolved | dismissed
  reviewedById: integer('reviewed_by_id').references(() => users.id, { onDelete: 'set null' }),
  resolutionNotes: text('resolution_notes').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const platformAnnouncements = pgTable('platform_announcements', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  severity: text('severity').notNull().default('info'), // info | warning
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull().default(''),
    targetId: text('target_id').notNull().default(''),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('audit_logs_created_idx').on(t.createdAt)],
);
