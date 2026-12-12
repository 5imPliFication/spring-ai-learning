import { describe, expect, it } from 'vitest';
import { peerChanges, rms, shouldOffer, speakingWithHold, SPEAKING_HOLD_MS, withCallState } from './callLogic';

const p = (userId: string) => ({ userId, displayName: userId, muted: false });

describe('shouldOffer', () => {
  it('picks exactly one side of every pair', () => {
    expect(shouldOffer('a', 'b')).toBe(true);
    expect(shouldOffer('b', 'a')).toBe(false);
  });
});

describe('peerChanges', () => {
  it('opens links to newcomers and closes links to people who left, never to myself', () => {
    expect(peerChanges(['b', 'c'], [p('me'), p('c'), p('d')], 'me')).toEqual({ added: ['d'], removed: ['b'] });
  });

  it('closes everything when the call is empty', () => {
    expect(peerChanges(['b'], [], 'me')).toEqual({ added: [], removed: ['b'] });
  });
});

describe('withCallState', () => {
  it('drops ended calls and keeps others', () => {
    const calls = { r1: [p('a')], r2: [p('b')] };
    expect(withCallState(calls, 'r1', [])).toEqual({ r2: [p('b')] });
    expect(withCallState(calls, 'r3', [p('c')])).toEqual({ ...calls, r3: [p('c')] });
  });
});

describe('speaking', () => {
  it('measures level', () => {
    expect(rms(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5);
    expect(rms(new Float32Array())).toBe(0);
  });

  it('holds through short gaps between words', () => {
    const loud = speakingWithHold(0.1, 0, 1000);
    expect(loud).toEqual({ speaking: true, lastLoudAt: 1000 });
    expect(speakingWithHold(0, 1000, 1000 + SPEAKING_HOLD_MS - 1).speaking).toBe(true);
    expect(speakingWithHold(0, 1000, 1000 + SPEAKING_HOLD_MS + 1).speaking).toBe(false);
  });
});
