import { useSyncExternalStore } from 'react';

/**
 * Who's online, shared by every component that shows it (member list, DM header, friends).
 * Seeded from REST snapshots (members, friends) and kept current by PRESENCE events from room topics
 * and /user/queue/presence.
 */
export interface PresenceInfo {
  online: boolean;
  lastSeenAt?: string | null;
}

export interface PresenceEventPayload {
  type: 'PRESENCE';
  userId: string;
  online: boolean;
  lastSeenAt?: string | null;
}

let state = new Map<string, PresenceInfo>();
const listeners = new Set<() => void>();

function emit(next: Map<string, PresenceInfo>) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPresence(userId: string): PresenceInfo | undefined {
  return state.get(userId);
}

/** Snapshot from the API; replaces what we knew about these users. */
export function seedPresence(entries: Array<{ userId: string; online?: boolean; lastSeenAt?: string | null }>): void {
  let changed = false;
  const next = new Map(state);
  for (const e of entries) {
    if (e.online === undefined) continue;
    const prev = next.get(e.userId);
    if (prev?.online === e.online && prev?.lastSeenAt === e.lastSeenAt) continue;
    next.set(e.userId, { online: e.online, lastSeenAt: e.lastSeenAt ?? null });
    changed = true;
  }
  if (changed) emit(next);
}

export function applyPresenceEvent(e: PresenceEventPayload): void {
  const prev = state.get(e.userId);
  const lastSeenAt = e.online ? prev?.lastSeenAt ?? null : e.lastSeenAt ?? new Date().toISOString();
  if (prev?.online === e.online && prev?.lastSeenAt === lastSeenAt) return;
  emit(new Map(state).set(e.userId, { online: e.online, lastSeenAt }));
}

export function resetPresence(): void {
  emit(new Map());
}

/** Re-renders when this user's presence changes. */
export function usePresence(userId: string | undefined): PresenceInfo | undefined {
  return useSyncExternalStore(subscribe, () => (userId ? state.get(userId) : undefined));
}

/** "Online", "Last seen just now", "Last seen 5m ago", "... 3h ago", "... 2d ago"; null if unknown. */
export function presenceLabel(info: PresenceInfo | undefined, now = Date.now()): string | null {
  if (!info) return null;
  if (info.online) return 'Online';
  if (!info.lastSeenAt) return 'Offline';
  const minutes = Math.floor((now - new Date(info.lastSeenAt).getTime()) / 60_000);
  if (minutes < 1) return 'Last seen just now';
  if (minutes < 60) return `Last seen ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Last seen ${hours}h ago`;
  return `Last seen ${Math.floor(hours / 24)}d ago`;
}
