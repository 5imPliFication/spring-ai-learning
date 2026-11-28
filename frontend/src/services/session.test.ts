import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResponse } from '../types';
import {
  accessTokenNeedsRefresh, authHttp, ensureFreshAccessToken, getAccessToken, refreshSession, REFRESH_SKEW_MS, setSession,
} from './session';
import { shouldRetryAfterRefresh } from './api';

const session = (token: string, expiresInSeconds = 900): AuthResponse => ({
  token, userId: 'u1', username: 'alice', displayName: 'Alice', role: 'USER', email: 'a@example.com', expiresInSeconds,
});

beforeEach(() => setSession(null));
afterEach(() => vi.restoreAllMocks());

describe('session', () => {
  it('needs a refresh when signed out, or within the skew window of expiry', () => {
    expect(accessTokenNeedsRefresh()).toBe(true);
    setSession(session('t1', 900), 0);
    expect(accessTokenNeedsRefresh(0)).toBe(false);
    expect(accessTokenNeedsRefresh(900_000 - REFRESH_SKEW_MS - 1)).toBe(false);
    expect(accessTokenNeedsRefresh(900_000 - REFRESH_SKEW_MS)).toBe(true);
  });

  it('shares one in-flight refresh between concurrent callers', async () => {
    const post = vi.spyOn(authHttp, 'post').mockResolvedValue({ data: session('fresh') });
    const [a, b, c] = await Promise.all([refreshSession(), refreshSession(), ensureFreshAccessToken()]);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/refresh');
    expect(a?.token).toBe('fresh');
    expect(b?.token).toBe('fresh');
    expect(c).toBe('fresh');
    expect(getAccessToken()).toBe('fresh');
  });

  it('signs out when the server rejects the refresh cookie', async () => {
    setSession(session('old', 1), 0);
    vi.spyOn(authHttp, 'post').mockRejectedValue({ response: { status: 401 } });
    expect(await refreshSession()).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('keeps the session through a network blip', async () => {
    setSession(session('still-good'));
    vi.spyOn(authHttp, 'post').mockRejectedValue(new Error('offline'));
    expect(await refreshSession()).toBeNull();
    expect(getAccessToken()).toBe('still-good');
  });

  it('does not refresh a token that is still fresh', async () => {
    setSession(session('t'));
    const post = vi.spyOn(authHttp, 'post');
    expect(await ensureFreshAccessToken()).toBe('t');
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the CSRF header and credentials on auth calls', () => {
    expect(authHttp.defaults.withCredentials).toBe(true);
    expect(authHttp.defaults.headers['X-Requested-With']).toBe('XMLHttpRequest');
  });
});

describe('shouldRetryAfterRefresh', () => {
  it('retries a 401 from a normal call once', () => {
    expect(shouldRetryAfterRefresh(401, '/rooms', false)).toBe(true);
    expect(shouldRetryAfterRefresh(401, '/rooms', true)).toBe(false);
  });

  it('never retries auth endpoints or other statuses', () => {
    expect(shouldRetryAfterRefresh(401, '/auth/login', false)).toBe(false);
    expect(shouldRetryAfterRefresh(403, '/rooms', false)).toBe(false);
    expect(shouldRetryAfterRefresh(undefined, '/rooms', false)).toBe(false);
  });
});
