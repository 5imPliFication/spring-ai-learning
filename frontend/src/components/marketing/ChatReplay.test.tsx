// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ChatReplay, SCENARIOS } from './ChatReplay';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const motion = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));

describe('ChatReplay', () => {
  it('shows the whole conversation at once when the user prefers reduced motion', () => {
    motion(true);
    render(<ChatReplay lines={SCENARIOS[0].lines} />);
    for (const line of SCENARIOS[0].lines) expect(screen.getByText(line.text)).toBeTruthy();
  });

  it('otherwise plays it: typing first, then the message, then Azura streams its reply', async () => {
    motion(false);
    vi.useFakeTimers();
    const lines = [{ who: 'Leo', text: '@ai hi' }, { who: 'Azura', ai: true, text: 'Hello there, Leo!' }];
    render(<ChatReplay lines={lines} />);
    expect(screen.queryByText('@ai hi')).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByText('@ai hi')).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(screen.queryByText('Hello there, Leo!')).toBeNull(); // Azura is still "typing"

    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByText('Hello there, Leo!')).toBeTruthy();
  });
});
