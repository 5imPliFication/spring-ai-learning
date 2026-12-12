import axios from 'axios';
import type {
  AuthResponse,
  Room,
  Message,
  User,
  Friend,
  RoomMember,
  AdminDashboardStats,
  UpdateProfileRequest,
  UpdateRoomRequest,
  AppNotification,
  NotificationMode,
  NotificationSettingsResponse,
  OAuthStatusResponse,
  PresignedUploadRequest,
  PresignedUploadResponse,
  CalendarActionCard,
  ReadState,
  CallParticipant,
} from '../types';
import { API_BASE_URL } from './config';
import { authHttp, ensureFreshAccessToken, getAccessToken, refreshSession, setSession } from './session';

export const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  headers: {
    'Content-Type': 'application/json',
  },
});

let onErrorHandler: ((error: { code: 401 | 403 | 404 | 500; title: string; message: string }) => void) | null = null;

export const setGlobalErrorHandler = (handler: typeof onErrorHandler) => {
  onErrorHandler = handler;
};

const isAuthUrl = (url: string | undefined) => (url ?? '').replace(/^\/+/, '').startsWith('auth/');

apiClient.interceptors.request.use(async (config) => {
  // Only when signed in: renew a token that's about to expire instead of sending it and getting a 401.
  const token = getAccessToken() ? await ensureFreshAccessToken() : null;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * A 401 means the stored session is no longer valid, except on the login/register endpoints,
 * where it just means wrong credentials and the form shows the server's message.
 */
export function isSessionExpired(status: number, url: string | undefined): boolean {
  return status === 401 && !isAuthUrl(url);
}

/** Whether a failed request should be retried once after refreshing the access token. */
export function shouldRetryAfterRefresh(status: number | undefined, url: string | undefined, alreadyRetried: boolean): boolean {
  return status === 401 && !isAuthUrl(url) && !alreadyRetried;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (error.response && config && shouldRetryAfterRefresh(error.response.status, config.url, !!config._retried)) {
      // The access token may have been revoked or expired mid-flight: refresh once and replay the request.
      config._retried = true;
      const refreshed = await refreshSession();
      if (refreshed) {
        config.headers.Authorization = `Bearer ${refreshed.token}`;
        return apiClient(config);
      }
    }

    if (error.response) {
      const status = error.response.status;

      if (isSessionExpired(status, config?.url)) {
        setSession(null);
        if (onErrorHandler) {
          onErrorHandler({
            code: 401,
            title: 'Session Expired',
            message: 'Your session has expired. Please sign in again.',
          });
        }
      } else if (status >= 500) {
        if (onErrorHandler) {
          onErrorHandler({
            code: 500,
            title: 'Server Error',
            message: 'An unexpected internal server error occurred. Please try again later.',
          });
        }
      }
    }
    return Promise.reject(error);
  }
);

/** Login/register/logout go through authHttp, so the browser stores and sends the refresh cookie. */
export const authApi = {
  login: async (username: string, password: string): Promise<AuthResponse> => {
    const res = await authHttp.post<AuthResponse>('/login', { username, password });
    return res.data;
  },

  register: async (username: string, password: string, displayName: string, email: string): Promise<AuthResponse> => {
    const res = await authHttp.post<AuthResponse>('/register', { username, password, displayName, email });
    return res.data;
  },

  logout: async (): Promise<void> => {
    await authHttp.post('/logout');
  },

  /** Ends the session on every device; needs a valid access token. */
  logoutEverywhere: async (): Promise<number> => {
    const token = await ensureFreshAccessToken();
    const res = await authHttp.post<{ revokedSessions: number }>('/logout-all', null, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return res.data.revokedSessions;
  },
};

export const userApi = {
  getProfile: async (): Promise<User> => {
    const res = await apiClient.get<User>('/users/me');
    return res.data;
  },

  updateProfile: async (data: UpdateProfileRequest): Promise<User> => {
    const res = await apiClient.put<User>('/users/me', data);
    return res.data;
  },

  uploadAvatar: async (file: File): Promise<User> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiClient.post<User>('/users/me/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  deleteAccount: async (): Promise<void> => {
    await apiClient.delete('/users/me');
  },

  searchUsers: async (query: string): Promise<User[]> => {
    const res = await apiClient.get<User[]>(`/users/search?query=${encodeURIComponent(query)}`);
    return res.data;
  },

  getPublicProfile: async (userId: string): Promise<User> => {
    const res = await apiClient.get<User>(`/users/${userId}/profile`);
    return res.data;
  },
};

export const friendApi = {
  sendRequest: async (friendId: string): Promise<void> => {
    await apiClient.post('/friends/request', { friendId });
  },

  acceptRequest: async (friendshipId: number): Promise<void> => {
    await apiClient.post(`/friends/accept/${friendshipId}`);
  },

  declineRequest: async (friendshipId: number): Promise<void> => {
    await apiClient.post(`/friends/decline/${friendshipId}`);
  },

  getRequests: async (): Promise<Friend[]> => {
    const res = await apiClient.get<Friend[]>('/friends/requests');
    return res.data;
  },

  getFriends: async (): Promise<Friend[]> => {
    const res = await apiClient.get<Friend[]>('/friends');
    return res.data;
  },

  getOrCreateDM: async (friendId: string): Promise<Room> => {
    const res = await apiClient.post<Room>(`/friends/dm?friendId=${encodeURIComponent(friendId)}`);
    return res.data;
  },

  unfriend: async (friendId: string): Promise<void> => {
    await apiClient.delete(`/friends/${encodeURIComponent(friendId)}`);
  },
};

export const roomApi = {
  getRooms: async (): Promise<Room[]> => {
    const res = await apiClient.get<Room[]>('/rooms');
    return res.data;
  },

  getJoinedRooms: async (): Promise<Room[]> => {
    const res = await apiClient.get<Room[]>('/rooms/joined');
    return res.data;
  },

  searchRooms: async (query: string): Promise<Room[]> => {
    const res = await apiClient.get<Room[]>(`/rooms/search?query=${encodeURIComponent(query)}`);
    return res.data;
  },

  createRoom: async (name: string, password?: string, isPrivate?: boolean): Promise<Room> => {
    const res = await apiClient.post<Room>('/rooms', { name, password, isPrivate });
    return res.data;
  },

  getRoom: async (roomId: string): Promise<Room> => {
    const res = await apiClient.get<Room>(`/rooms/${roomId}`);
    return res.data;
  },

  getInviteLink: async (roomId: string): Promise<{ url: string }> => {
    const res = await apiClient.get<{ url: string }>(`/rooms/${roomId}/invite`);
    return res.data;
  },

  /** One page of history, oldest first. Pass {@code before} (the oldest loaded id) to page further back. */
  getMessages: async (roomId: string, opts: { before?: number; limit?: number } = {}): Promise<Message[]> => {
    const res = await apiClient.get<Message[]>(`/rooms/${roomId}/messages`, {
      params: { before: opts.before, limit: opts.limit },
    });
    return res.data;
  },

  getReadState: async (roomId: string): Promise<ReadState[]> => {
    const res = await apiClient.get<ReadState[]>(`/rooms/${roomId}/read-state`);
    return res.data;
  },

  getMembers: async (roomId: string): Promise<RoomMember[]> => {
    const res = await apiClient.get<RoomMember[]>(`/rooms/${roomId}/members`);
    return res.data;
  },

  updateRoom: async (roomId: string, data: UpdateRoomRequest): Promise<void> => {
    await apiClient.patch(`/rooms/${roomId}`, data);
  },

  joinRoom: async (roomId: string, password?: string): Promise<void> => {
    await apiClient.post(`/rooms/${roomId}/join`, { password });
  },

  leaveRoom: async (roomId: string): Promise<void> => {
    await apiClient.post(`/rooms/${roomId}/leave`);
  },

  deleteRoom: async (roomId: string): Promise<void> => {
    await apiClient.delete(`/rooms/${roomId}`);
  },

  kickMember: async (roomId: string, targetUserId: string): Promise<void> => {
    await apiClient.delete(`/rooms/${roomId}/members/${targetUserId}`);
  },

  deleteMessage: async (roomId: string, messageId: number): Promise<void> => {
    await apiClient.delete(`/rooms/${roomId}/messages/${messageId}`);
  },

  getNotificationSettings: async (roomId: string): Promise<NotificationSettingsResponse> => {
    const res = await apiClient.get<NotificationSettingsResponse>(`/rooms/${roomId}/notification-settings`);
    return res.data;
  },

  updateNotificationSettings: async (roomId: string, mode: NotificationMode): Promise<void> => {
    await apiClient.put(`/rooms/${roomId}/notification-settings`, { mode });
  },

  markRoomRead: async (roomId: string): Promise<void> => {
    await apiClient.post(`/rooms/${roomId}/read`);
  },
};

export const mediaApi = {
  requestPresignedUpload: async (data: PresignedUploadRequest): Promise<PresignedUploadResponse> => {
    const res = await apiClient.post<PresignedUploadResponse>('/uploads/presign', data);
    return res.data;
  },

  uploadToR2: async (uploadUrl: string, file: File, onProgress?: (percent: number) => void): Promise<void> => {
    await axios.put(uploadUrl, file, {
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      onUploadProgress: (e: any) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      },
    });
  },
};

export const notificationApi = {
  getNotifications: async (limit = 50): Promise<AppNotification[]> => {
    const res = await apiClient.get<AppNotification[]>(`/notifications?limit=${limit}`);
    return res.data;
  },

  getUnreadCount: async (): Promise<number> => {
    const res = await apiClient.get<{ count: number }>('/notifications/unread-count');
    return res.data.count;
  },

  markRead: async (id: number): Promise<void> => {
    await apiClient.post(`/notifications/${id}/read`);
  },

  markAllRead: async (): Promise<void> => {
    await apiClient.post('/notifications/read-all');
  },
};

export const oauthApi = {
  getConnectUrl: async (): Promise<string> => {
    const res = await apiClient.get<{ authUrl: string }>('/oauth/google/connect');
    return res.data.authUrl;
  },

  getStatus: async (): Promise<OAuthStatusResponse> => {
    const res = await apiClient.get<OAuthStatusResponse>('/oauth/google/status');
    return res.data;
  },

  disconnect: async (): Promise<void> => {
    await apiClient.delete('/oauth/google');
  },
};

export const calendarActionApi = {
  getAction: async (actionId: string): Promise<CalendarActionCard> => {
    const res = await apiClient.get<CalendarActionCard>(`/calendar/actions/${actionId}`);
    return res.data;
  },

  confirm: async (actionId: string): Promise<{ status: string; message: string }> => {
    const res = await apiClient.post<{ status: string; message: string }>(`/calendar/actions/${actionId}/confirm`);
    return res.data;
  },

  decline: async (actionId: string): Promise<{ status: string; message: string }> => {
    const res = await apiClient.post<{ status: string; message: string }>(`/calendar/actions/${actionId}/decline`);
    return res.data;
  },
};

export const adminApi = {
  getDashboardStats: async (): Promise<AdminDashboardStats> => {
    const res = await apiClient.get<AdminDashboardStats>('/admin/dashboard/stats');
    return res.data;
  },

  getUsers: async (): Promise<User[]> => {
    const res = await apiClient.get<User[]>('/admin/users');
    return res.data;
  },

  deleteUser: async (userId: string, hard = false): Promise<void> => {
    await apiClient.delete(`/admin/users/${userId}?hard=${hard}`);
  },

  getRooms: async (): Promise<Room[]> => {
    const res = await apiClient.get<Room[]>('/admin/rooms');
    return res.data;
  },

  deleteRoom: async (roomId: string, hard = false): Promise<void> => {
    await apiClient.delete(`/admin/rooms/${roomId}?hard=${hard}`);
  },

  getMessages: async (): Promise<Message[]> => {
    const res = await apiClient.get<Message[]>('/admin/messages');
    return res.data;
  },

  deleteMessage: async (messageId: number, hard = false): Promise<void> => {
    await apiClient.delete(`/admin/messages/${messageId}?hard=${hard}`);
  },
};

export const callApi = {
  /** Calls going on in my rooms: roomId → who's in it. */
  getActive: async (): Promise<Record<string, CallParticipant[]>> => {
    const res = await apiClient.get<Record<string, CallParticipant[]>>('/calls');
    return res.data;
  },
  /** STUN/TURN for RTCPeerConnection. TURN credentials expire, so fetch per call. */
  getIceServers: async (): Promise<RTCIceServer[]> => {
    const res = await apiClient.get<{ iceServers: RTCIceServer[] }>('/calls/ice-servers');
    return res.data.iceServers;
  },
};
