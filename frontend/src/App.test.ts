import { describe, expect, it } from 'vitest';
import { screenFor } from './App';

describe('screenFor', () => {
  it('sends a signed-out visitor away from a room URL (e.g. right after logging out)', () => {
    expect(screenFor('/rooms/abc', false)).toEqual({ redirect: '/login' });
  });

  it('shows the landing page and auth pages to signed-out visitors, and keeps invite links', () => {
    expect(screenFor('/', false)).toBe('landing');
    expect(screenFor('/login', false)).toBe('login');
    expect(screenFor('/signup', false)).toBe('signup');
    expect(screenFor('/invite/r1', false)).toBe('invite');
  });

  it('takes signed-in users from the auth pages into the app', () => {
    expect(screenFor('/login', true)).toEqual({ redirect: '/' });
    expect(screenFor('/', true)).toBe('chat');
    expect(screenFor('/rooms/abc', true)).toBe('chat');
    expect(screenFor('/invite/r1', true)).toBe('invite');
  });
});
