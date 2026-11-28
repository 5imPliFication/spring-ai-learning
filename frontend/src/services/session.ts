import axios, { type AxiosInstance } from 'axios';
import type { AuthResponse } from '../types';
import { API_BASE_URL } from './config';

/**
 * The signed-in session, held in memory only.
 *
 * - The access token (15 min) lives in this module: never in localStorage, so an XSS can't lift a long-lived token.
 * - The refresh token is an httpOnly cookie the browser sends only to /api/v1/auth; scripts can't read it at all.
 * - A page load or an expiring access token calls /auth/refresh, which rotates the cookie and returns a new token.
 */

/** Calls that authenticate with the cookie. No interceptors (so refresh can't recurse) and always with credentials. */
export const authHttp: AxiosInstance = axios.create({
  baseURL: `${API_BASE_URL}/api/v1/auth`,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    // Required by the server on cookie endpoints: cross-site pages can't send it without passing CORS.
    'X-Requested-With': 'XMLHttpRequest',
  },
});

/** Refresh this long before the access token actually expires, to absorb clock skew and slow requests. */
export const REFRESH_SKEW_MS = 60_000;

let accessToken: string | null = null;
let expiresAtMs = 0;
let inflight: Promise<AuthResponse | null> | null = null;
const listeners = new Set<(session: AuthResponse | null) => void>();

export function getAccessToken(): string | null {
  return accessToken;
}

/** Store (or clear, with null) the session from a login/register/refresh response. */
export function setSession(res: AuthResponse | null, now = Date.now()): void {
  accessToken = res?.token ?? null;
  expiresAtMs = res ? now + res.expiresInSeconds * 1000 : 0;
  listeners.forEach((l) => l(res));
}

export function onSessionChange(listener: (session: AuthResponse | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function accessTokenNeedsRefresh(now = Date.now()): boolean {
  return !accessToken || now >= expiresAtMs - REFRESH_SKEW_MS;
}

async function doRefresh(): Promise<AuthResponse | null> {
  try {
    const res = await authHttp.post<AuthResponse>('/refresh');
    setSession(res.data);
    return res.data;
  } catch (err: any) {
    // 401: the cookie is gone, expired or revoked: signed out. Anything else (offline, 5xx): keep what we have.
    if (err?.response?.status === 401 || err?.response?.status === 403) setSession(null);
    return null;
  }
}

/**
 * One refresh at a time. In this tab, concurrent callers share the in-flight request. Across tabs, the Web Locks API
 * queues them, so two tabs never present the same cookie at once (the server would otherwise see a reused token;
 * it tolerates that for a few seconds, this just avoids relying on it).
 */
export function refreshSession(): Promise<AuthResponse | null> {
  if (inflight) return inflight;
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const run = locks?.request
    ? locks.request('azura-auth-refresh', () => doRefresh())
    : doRefresh();
  inflight = Promise.resolve(run).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** A usable access token, refreshing first if it's missing or about to expire; null when signed out. */
export async function ensureFreshAccessToken(): Promise<string | null> {
  if (!accessTokenNeedsRefresh()) return accessToken;
  const res = await refreshSession();
  return res?.token ?? null;
}

/** Tells other open tabs about a logout, so they drop their in-memory session too. */
const channel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('azura-auth') : null;

export function broadcastLogout(): void {
  channel?.postMessage({ type: 'logout' });
}

export function onLogoutElsewhere(handler: () => void): () => void {
  if (!channel) return () => {};
  const listener = (e: MessageEvent) => {
    if (e.data?.type === 'logout') handler();
  };
  channel.addEventListener('message', listener);
  return () => channel.removeEventListener('message', listener);
}

/** Tokens from before refresh tokens existed; they're no longer used and shouldn't linger in storage. */
export function clearLegacyStorage(): void {
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  } catch {
    // storage unavailable (private mode): nothing to clear
  }
}
