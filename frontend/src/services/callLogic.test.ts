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

describe('asking Azura: end of question', () => {
  it('waits for speech, then sends after 1.2 s of quiet', async () => {
    const { startAskVad, askVadStep, ASK_SILENCE_MS } = await import('./callLogic');
    let vad = startAskVad(0);
    let step = askVadStep(vad, 0, 2000);
    expect(step.result).toBe('continue'); // still waiting for them to start
    vad = askVadStep(step.vad, 0.1, 2500).vad; // talking
    vad = askVadStep(vad, 0.1, 3000).vad;
    expect(askVadStep(vad, 0, 3000 + ASK_SILENCE_MS - 1).result).toBe('continue'); // a pause between words
    expect(askVadStep(vad, 0, 3000 + ASK_SILENCE_MS).result).toBe('send');
  });

  it('gives up when nothing is said', async () => {
    const { startAskVad, askVadStep, ASK_NO_SPEECH_MS } = await import('./callLogic');
    expect(askVadStep(startAskVad(0), 0, ASK_NO_SPEECH_MS).result).toBe('cancel');
  });

  it('cuts off a question that runs too long', async () => {
    const { startAskVad, askVadStep, ASK_MAX_MS } = await import('./callLogic');
    const vad = askVadStep(startAskVad(0), 0.1, 100).vad;
    expect(askVadStep(vad, 0.1, ASK_MAX_MS).result).toBe('send');
  });
});
