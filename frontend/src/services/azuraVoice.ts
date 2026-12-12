import { speechTimeoutMs } from './callLogic';

/**
 * The browser's own speech APIs, for talking to Azura in a call: speech recognition to turn the question into
 * text, and speech synthesis to read her answer. Both are free and need no server; Chrome and Edge send the
 * recognised audio to Google or Microsoft. Firefox has no speech recognition, so asking is unavailable there.
 */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionSupported(): boolean {
  return recognitionClass() !== null;
}

export interface Recognizer {
  /** Stop listening and get everything heard, once the last results are in. */
  finish(): Promise<string>;
  abort(): void;
}

/** Starts listening. {@code onText} gets the transcript so far (final words plus the current guess) as it changes. */
export function startRecognizer(onText: (text: string) => void, onError: (error: string) => void): Recognizer | null {
  const Ctor = recognitionClass();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = navigator.language || 'en-US';
  rec.continuous = true;
  rec.interimResults = true;

  let finalText = '';
  let interim = '';
  let ended = false;
  let resolveEnd: (() => void) | null = null;
  const transcript = () => `${finalText} ${interim}`.replace(/\s+/g, ' ').trim();

  rec.onresult = (e: any) => {
    interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += ` ${r[0].transcript}`;
      else interim += ` ${r[0].transcript}`;
    }
    onText(transcript());
  };
  rec.onerror = (e: any) => {
    // "no-speech" and "aborted" are normal endings; the rest mean recognition can't work here.
    if (e?.error && e.error !== 'no-speech' && e.error !== 'aborted') onError(e.error);
  };
  rec.onend = () => {
    ended = true;
    resolveEnd?.();
  };
  try {
    rec.start();
  } catch {
    return null;
  }

  return {
    finish: () => new Promise<string>((resolve) => {
      if (ended) {
        resolve(transcript());
        return;
      }
      // The final results arrive before "end"; don't wait forever if it never comes.
      const timer = setTimeout(() => resolve(transcript()), 1500);
      resolveEnd = () => {
        clearTimeout(timer);
        resolve(transcript());
      };
      try { rec.stop(); } catch { /* already stopped */ }
    }),
    abort: () => {
      rec.onresult = null;
      rec.onend = null;
      try { rec.abort(); } catch { /* already stopped */ }
    },
  };
}

/**
 * Reads Azura's sentences aloud, in order. Tells its owner when it starts and when everything queued is spoken.
 */
export class Speaker {
  private pending = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private voice: SpeechSynthesisVoice | null | undefined;
  /** Bumped on cancel, so callbacks from cancelled speech are ignored. */
  private generation = 0;
  silent = false;

  private readonly onStart: () => void;
  private readonly onIdle: () => void;

  constructor(onStart: () => void, onIdle: () => void) {
    this.onStart = onStart;
    this.onIdle = onIdle;
  }

  get speaking(): boolean {
    return this.pending > 0;
  }

  speak(text: string) {
    if (this.silent || typeof speechSynthesis === 'undefined' || !text.trim()) return;
    const generation = this.generation;
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = this.pickVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? navigator.language ?? 'en-US';

    if (this.pending++ === 0) this.onStart();
    let finished = false;
    const finish = () => {
      if (finished || generation !== this.generation) return;
      finished = true;
      clearTimeout(timer);
      this.timers.delete(timer);
      if (--this.pending === 0) this.onIdle();
    };
    const timer = setTimeout(finish, speechTimeoutMs(text));
    this.timers.add(timer);
    utterance.onend = finish;
    utterance.onerror = finish;
    speechSynthesis.speak(utterance);
  }

  cancel() {
    this.generation++;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    const wasSpeaking = this.pending > 0;
    this.pending = 0;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    if (wasSpeaking) this.onIdle();
  }

  /** A voice in the page's language; Chrome's online "Google" voices sound best, otherwise prefer local ones. */
  private pickVoice(): SpeechSynthesisVoice | null {
    if (this.voice !== undefined && this.voice !== null) return this.voice;
    const voices = speechSynthesis.getVoices();
    if (voices.length === 0) return null; // not loaded yet; the default voice will do for now
    const lang = (navigator.language || 'en-US').toLowerCase();
    const base = lang.split('-')[0];
    const matching = voices.filter((v) => v.lang.toLowerCase() === lang);
    const sameLanguage = matching.length ? matching : voices.filter((v) => v.lang.toLowerCase().startsWith(base));
    this.voice = sameLanguage.find((v) => v.name.includes('Google'))
      ?? sameLanguage.find((v) => v.localService)
      ?? sameLanguage[0]
      ?? null;
    return this.voice;
  }
}
