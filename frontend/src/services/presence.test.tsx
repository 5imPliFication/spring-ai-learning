// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { applyPresenceEvent, getPresence, presenceLabel, resetPresence, seedPresence, usePresence } from './presence';

afterEach(() => {
  cleanup();
  resetPresence();
});

const Status = ({ userId }: { userId: string }) => <span>{presenceLabel(usePresence(userId)) ?? 'unknown'}</span>;

describe('presence store', () => {
  it('seeds from snapshots and follows live events', () => {
    render(<Status userId="bob" />);
    expect(screen.getByText('unknown')).toBeTruthy();

    act(() => seedPresence([{ userId: 'bob', online: true }]));
    expect(screen.getByText('Online')).toBeTruthy();

    act(() => applyPresenceEvent({ type: 'PRESENCE', userId: 'bob', online: false, lastSeenAt: new Date().toISOString() }));
    expect(screen.getByText('Last seen just now')).toBeTruthy();
  });

  it('ignores snapshot entries without presence data', () => {
    seedPresence([{ userId: 'x' }]);
    expect(getPresence('x')).toBeUndefined();
  });
});

describe('presenceLabel', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const ago = (ms: number) => ({ online: false, lastSeenAt: new Date(now - ms).toISOString() });

  it('formats relative last-seen times', () => {
    expect(presenceLabel({ online: true }, now)).toBe('Online');
    expect(presenceLabel(ago(30_000), now)).toBe('Last seen just now');
    expect(presenceLabel(ago(5 * 60_000), now)).toBe('Last seen 5m ago');
    expect(presenceLabel(ago(3 * 3600_000), now)).toBe('Last seen 3h ago');
    expect(presenceLabel(ago(2 * 86400_000), now)).toBe('Last seen 2d ago');
    expect(presenceLabel({ online: false }, now)).toBe('Offline');
    expect(presenceLabel(undefined, now)).toBeNull();
  });
});
