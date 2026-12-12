import { Client } from '@stomp/stompjs';
import type { StompSubscription, StompHeaders } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import type { ChatMessagePayload, AppNotification, UserNotice, CallEvent, CallSignal } from '../types';
import { API_BASE_URL } from './config';
import { ensureFreshAccessToken } from './session';
import type { PresenceEventPayload } from './presence';

export class WebSocketService {
  private client: Client | null = null;
  private subscriptions = new Map<string, StompSubscription>();
  private pendingSubscriptions = new Map<string, (frame: any) => void>();
  /** Every active topic's handler, kept so subscriptions can be re-made after a reconnect. */
  private callbacks = new Map<string, (frame: any) => void>();
  private isConnected = false;
  /** Run on every successful (re)connect, e.g. to re-announce being in a call: the server forgot the old session. */
  private connectListeners = new Set<() => void>();

  /**
   * Connects (and keeps reconnecting) with a fresh access token each time: the server checks the token only on
   * CONNECT, and with 15-minute tokens the one from the first connect is usually expired by the next reconnect.
   */
  public connect(onConnected?: () => void, onError?: (err: any) => void): void {
    if (this.client) {
      if (this.isConnected && onConnected) onConnected();
      return;
    }

    const client = new Client({
      // A new SockJS per attempt: a closed socket can't be reopened.
      webSocketFactory: () => new SockJS(`${API_BASE_URL}/ws-chat`),
      reconnectDelay: 5000,
      beforeConnect: async () => {
        const token = await ensureFreshAccessToken();
        const headers: StompHeaders = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        client.connectHeaders = headers;
      },
      onConnect: () => {
        this.isConnected = true;
        console.log('[WebSocket] Connected');
        this.resubscribeAll();
        this.connectListeners.forEach((l) => l());
        if (onConnected) onConnected();
      },
      onStompError: (frame) => {
        console.error('[WebSocket] STOMP Error:', frame);
        if (onError) onError(frame);
      },
      onWebSocketClose: () => {
        this.isConnected = false;
        console.log('[WebSocket] Connection closed');
      }
    });
    this.client = client;
    client.activate();
  }

  /**
   * After a (re)connect: the broker forgot every subscription with the old session, so make them all again.
   * Before, subscriptions were only flushed from the pending list, so a reconnect silently stopped room updates.
   */
  private resubscribeAll(): void {
    this.subscriptions.forEach((_sub, topic) => {
      const callback = this.callbacks.get(topic);
      if (callback) this.pendingSubscriptions.set(topic, callback);
    });
    this.subscriptions.clear();
    this.flushPendingSubscriptions();
  }

  private flushPendingSubscriptions(): void {
    if (!this.client || !this.isConnected) return;
    this.pendingSubscriptions.forEach((callback, topic) => {
      if (!this.subscriptions.has(topic)) {
        this.subscriptions.set(topic, this.client!.subscribe(topic, callback));
      }
    });
    this.pendingSubscriptions.clear();
  }

  private subscribe(topic: string, callback: (frame: any) => void): void {
    if (this.subscriptions.has(topic)) return;
    this.callbacks.set(topic, callback);
    if (!this.client || !this.isConnected) {
      this.pendingSubscriptions.set(topic, callback);
      return;
    }
    this.subscriptions.set(topic, this.client.subscribe(topic, callback));
  }

  public subscribeToRoom(roomId: string, onMessageReceived: (payload: ChatMessagePayload) => void): void {
    this.subscribe(`/topic/room/${roomId}`, (frame) => {
      try {
        const payload: ChatMessagePayload = JSON.parse(frame.body);
        onMessageReceived(payload);
      } catch (err) {
        console.error('[WebSocket] Error parsing message payload:', err);
      }
    });
  }

  public unsubscribeRoom(roomId: string): void {
    const topic = `/topic/room/${roomId}`;
    const sub = this.subscriptions.get(topic);
    if (sub) {
      sub.unsubscribe();
      this.subscriptions.delete(topic);
    }
    this.pendingSubscriptions.delete(topic);
    this.callbacks.delete(topic);
  }

  public subscribeToUserNotifications(userId: string, onNotification: (notification: AppNotification) => void): void {
    const topic = `/topic/user/${userId}/notifications`;
    this.subscribe(topic, (frame) => {
      try {
        const notification: AppNotification = JSON.parse(frame.body);
        onNotification(notification);
      } catch (err) {
        console.error('[WebSocket] Error parsing notification payload:', err);
      }
    });
  }

  /** Private notices for the logged-in user; the server resolves /user/queue/... to this session's queue. */
  public subscribeToUserNotices(onNotice: (notice: UserNotice) => void): () => void {
    const topic = '/user/queue/errors';
    this.subscribe(topic, (frame) => {
      try {
        onNotice(JSON.parse(frame.body) as UserNotice);
      } catch (err) {
        console.error('[WebSocket] Error parsing notice payload:', err);
      }
    });
    return () => this.unsubscribeTopic(topic);
  }

  /** Friends' presence changes, sent only to this user. */
  public subscribeToPresence(onPresence: (event: PresenceEventPayload) => void): () => void {
    const topic = '/user/queue/presence';
    this.subscribe(topic, (frame) => {
      try {
        onPresence(JSON.parse(frame.body) as PresenceEventPayload);
      } catch (err) {
        console.error('[WebSocket] Error parsing presence payload:', err);
      }
    });
    return () => this.unsubscribeTopic(topic);
  }

  /** Read receipt: "I've seen everything up to this message". Dropped silently while disconnected. */
  public sendRead(roomId: string, messageId: number): void {
    if (!this.client || !this.isConnected) return;
    this.client.publish({ destination: `/app/read/${roomId}`, body: JSON.stringify({ messageId }) });
  }

  public onConnect(listener: () => void): () => void {
    this.connectListeners.add(listener);
    return () => this.connectListeners.delete(listener);
  }

  public get connected(): boolean {
    return this.isConnected;
  }

  /** Voice-call news for this user (who's in which call, rings). */
  public subscribeToCalls(onEvent: (event: CallEvent) => void): () => void {
    const topic = '/user/queue/calls';
    this.subscribe(topic, (frame) => {
      try {
        onEvent(JSON.parse(frame.body) as CallEvent);
      } catch (err) {
        console.error('[WebSocket] Error parsing call event:', err);
      }
    });
    return () => this.unsubscribeTopic(topic);
  }

  /** WebRTC setup messages from other people in my call. */
  public subscribeToCallSignals(onSignal: (signal: CallSignal) => void): () => void {
    const topic = '/user/queue/call-signal';
    this.subscribe(topic, (frame) => {
      try {
        onSignal(JSON.parse(frame.body) as CallSignal);
      } catch (err) {
        console.error('[WebSocket] Error parsing call signal:', err);
      }
    });
    return () => this.unsubscribeTopic(topic);
  }

  /** /app/call/{roomId}/{action}. Returns false while disconnected. */
  public sendCall(
    roomId: string,
    action: 'join' | 'leave' | 'mute' | 'decline' | 'signal'
      | 'azura/add' | 'azura/remove' | 'azura/listening' | 'azura/ask' | 'azura/stop',
    body: object = {},
  ): boolean {
    if (!this.client || !this.isConnected) return false;
    this.client.publish({ destination: `/app/call/${roomId}/${action}`, body: JSON.stringify(body) });
    return true;
  }

  private unsubscribeTopic(topic: string): void {
    this.subscriptions.get(topic)?.unsubscribe();
    this.subscriptions.delete(topic);
    this.pendingSubscriptions.delete(topic);
    this.callbacks.delete(topic);
  }

  public isSubscribed(roomId: string): boolean {
    return this.subscriptions.has(`/topic/room/${roomId}`) || this.pendingSubscriptions.has(`/topic/room/${roomId}`);
  }

  public sendMessage(roomId: string, payload: ChatMessagePayload): void {
    if (!this.client || !this.isConnected) {
      console.error('[WebSocket] Cannot send message: not connected');
      return;
    }

    this.client.publish({
      destination: `/app/chat/${roomId}`,
      body: JSON.stringify(payload),
    });
  }

  public disconnect(): void {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
    this.subscriptions.clear();
    this.pendingSubscriptions.clear();
    this.callbacks.clear();
    this.connectListeners.clear();
    if (this.client) {
      this.client.deactivate();
      this.client = null;
    }
    this.isConnected = false;
  }
}

export const wsService = new WebSocketService();