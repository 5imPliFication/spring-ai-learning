import type { CallParticipant } from '../types';

/**
 * Pure rules for voice calls, kept apart from WebRTC so they can be unit tested.
 */

/** How long a direct call rings before giving up, on both sides. */
export const RING_TIMEOUT_MS = 30_000;

/**
 * Which of two people sends the WebRTC offer: always the one with the smaller id. Deciding by id rather than by who
 * joined last means two people joining at the same moment never both offer ("glare").
 */
export function shouldOffer(me: string, them: string): boolean {
  return me < them;
}

/** Which peer connections to open and close so they match who is in the call. */
export function peerChanges(
  connected: Iterable<string>,
  participants: CallParticipant[],
  me: string,
): { added: string[]; removed: string[] } {
  const wanted = new Set(participants.map((p) => p.userId).filter((id) => id !== me));
  const have = new Set(connected);
  return {
    added: [...wanted].filter((id) => !have.has(id)),
    removed: [...have].filter((id) => !wanted.has(id)),
  };
}

/** The calls-by-room map after a STATE event; an empty participant list means the call ended. */
export function withCallState(
  calls: Record<string, CallParticipant[]>,
  roomId: string,
  participants: CallParticipant[],
): Record<string, CallParticipant[]> {
  const next = { ...calls };
  if (participants.length === 0) delete next[roomId];
  else next[roomId] = participants;
  return next;
}

/** Root-mean-square level of an audio frame, 0..1. */
export function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/** Above this level counts as speaking; quiet room noise with noise suppression sits well below it. */
export const SPEAKING_LEVEL = 0.02;
/** Keeps the "speaking" ring on through the short gaps between words. */
export const SPEAKING_HOLD_MS = 350;

/**
 * Speaking with a hold: true while the level is above the threshold and for a short while after.
 * Returns the new state and when the level was last loud.
 */
export function speakingWithHold(level: number, lastLoudAt: number, now: number): { speaking: boolean; lastLoudAt: number } {
  if (level > SPEAKING_LEVEL) return { speaking: true, lastLoudAt: now };
  return { speaking: now - lastLoudAt < SPEAKING_HOLD_MS, lastLoudAt };
}
