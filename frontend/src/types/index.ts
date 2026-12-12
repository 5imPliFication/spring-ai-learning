export interface UserProfileLink {
  id?: number;
  label: string;
  url: string;
  position?: number;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  role?: 'ADMIN' | 'USER' | 'SYSTEM';
  avatarUrl?: string;
  lastActiveAt?: string;
  createdAt?: string;
  bio?: string;
  location?: string;
  gender?: string;
  phone?: string;
  email?: string;
  links?: UserProfileLink[];
  showBio?: boolean;
  showLocation?: boolean;
  showGender?: boolean;
  showPhone?: boolean;
  showLinks?: boolean;
}

export interface AuthResponse {
  token: string;
  userId: string;
  username: string;
  displayName: string;
  role: string;
  email: string;
  /** Lifetime of {@code token}, the access token. The refresh token is only ever in an httpOnly cookie. */
  expiresInSeconds: number;
}

export type NotificationMode = 'ALL' | 'MENTIONS_ONLY' | 'MUTED';

export interface Room {
  id: string;
  name: string;
  type: 'GROUP' | 'DIRECT';
  isProtected?: boolean;
  isPrivate?: boolean;
  createdBy?: string;
  createdAt: string;
  unreadCount?: number;
  notificationMode?: NotificationMode;
}

export interface CalendarActionCard {
  actionId: string;
  userId: string;
  calendarId: string;
  summary: string;
  startTime: string;
  endTime: string;
  description?: string | null;
  location?: string | null;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
}

export interface Message {
  id: number;
  senderId: string;
  senderName: string;
  content: string;
  messageType: 'TEXT' | 'IMAGE' | 'FILE' | 'AUDIO' | 'ACTION_CARD';
  mediaUrl?: string;
  createdAt: string;
  replyToId?: number;
  replyToSenderName?: string;
  replyToContent?: string;
  deleted?: boolean;
  actionCard?: CalendarActionCard;
  /** AI replies only: links the streamed bubble to its final saved message. */
  streamId?: string;
  /** True while an AI reply is still arriving; such messages have a temporary negative id. */
  streaming?: boolean;
}

/** Private feedback for one user, from /user/queue/errors. */
export interface UserNotice {
  type: 'RATE_LIMITED' | 'AI_BUSY';
  roomId: string | null;
  message: string;
  retryAfterSeconds: number | null;
}

export interface ChatMessagePayload {
  senderId: string;
  senderName: string;
  content: string | null;
  messageType?: string;
  mediaUrl?: string | null;
  type: 'CHAT' | 'TYPING' | 'IDLE' | 'DELETE' | 'STREAM_START' | 'STREAM_DELTA' | 'STREAM_ERROR' | 'PRESENCE' | 'READ';
  timestamp?: string;
  replyToId?: number;
  messageId?: number;
  deleted?: boolean;
  mentionedUserIds?: string[];
  actionCard?: CalendarActionCard;
  streamId?: string;
  /** Reply preview resolved by the server (the original may be older than the loaded history). */
  replyToSenderName?: string | null;
  replyToContent?: string | null;
  /** PRESENCE and READ events: whose status or read position this is. */
  userId?: string;
  /** PRESENCE */
  online?: boolean;
  lastSeenAt?: string | null;
  /** READ */
  lastReadMessageId?: number;
  lastReadAt?: string;
}

/** A member's read position in a room (GET /rooms/{id}/read-state). */
export interface ReadState {
  userId: string;
  lastReadMessageId: number;
  lastReadAt?: string;
}

export interface Friend {
  id: number;
  friendId: string;
  friendUsername: string;
  friendDisplayName: string;
  friendAvatarUrl?: string;
  status: 'PENDING' | 'ACCEPTED';
  createdAt: string;
  online?: boolean;
  lastSeenAt?: string | null;
}

export interface RoomMember {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  role: 'OWNER' | 'MEMBER';
  joinedAt: string;
  online?: boolean;
  lastSeenAt?: string | null;
}

export interface UpdateRoomRequest {
  name?: string;
  password?: string;
}

export interface PresignedUploadRequest {
  fileName: string;
  contentType: string;
  size: number;
}

export interface PresignedUploadResponse {
  uploadUrl: string;
  mediaUrl: string;
  messageType: 'IMAGE' | 'AUDIO' | 'FILE';
}

export interface MessageMedia {
  messageType: 'IMAGE' | 'AUDIO' | 'FILE';
  mediaUrl: string;
}

export interface AdminDashboardStats {
  dailyMessages: number;
  weeklyMessages: number;
  monthlyMessages: number;
  activeUsersCount: number;
  onlineUsersCount: number;
  totalRoomsCount: number;
  dailyTokensUsed: number;
  weeklyTokensUsed: number;
  monthlyTokensUsed: number;
}

export interface UpdateProfileRequest {
  displayName?: string;
  avatarUrl?: string;
  currentPassword?: string;
  newPassword?: string;
  bio?: string | null;
  location?: string | null;
  gender?: string | null;
  phone?: string | null;
  email?: string | null;
  links?: { label: string; url: string }[];
  showBio?: boolean;
  showLocation?: boolean;
  showGender?: boolean;
  showPhone?: boolean;
  showLinks?: boolean;
}

export interface OAuthStatusResponse {
  connected: boolean;
  googleEmail?: string | null;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body?: string;
  senderId?: string;
  senderName?: string;
  roomId?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationSettingsResponse {
  mode: NotificationMode;
}

export interface AppError {
  code: 401 | 403 | 404 | 500;
  title: string;
  message: string;
}

/** Someone in a voice call. */
export interface CallParticipant {
  userId: string;
  displayName: string;
  muted: boolean;
}

/** /user/queue/calls: see CallEvent.java for what each type means. */
export interface CallEvent {
  type: 'STATE' | 'RING' | 'DECLINED' | 'TAKEN_OVER' | 'FULL'
    | 'AZURA_LISTENING' | 'AZURA_LISTENING_END' | 'AZURA_ASKED' | 'AZURA_SAY' | 'AZURA_DONE' | 'AZURA_STOP' | 'AZURA_ERROR';
  roomId: string;
  participants?: CallParticipant[];
  /** STATE: whether Azura is in the call. */
  azura?: boolean;
  fromUserId?: string;
  fromName?: string;
  clientId?: string;
  /** AZURA_ASKED: the question; AZURA_SAY: a sentence to speak; AZURA_ERROR: why there's no answer. */
  text?: string;
  seq?: number;
}

/** /user/queue/call-signal: WebRTC setup from another participant. */
export interface CallSignal {
  roomId: string;
  from: string;
  kind: 'offer' | 'answer' | 'ice';
  data: any;
}
