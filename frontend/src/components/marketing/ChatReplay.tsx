import React, { useEffect, useState } from 'react';

export interface ReplayLine {
  who: string;
  text: string;
  ai?: boolean;
}

export interface Scenario {
  id: string;
  label: string;
  lines: ReplayLine[];
}

/** Short exchanges showing what Azura is for. Shared by the sign-in page and the landing page. */
export const SCENARIOS: Scenario[] = [
  {
    id: 'trip',
    label: 'Plan a trip',
    lines: [
      { who: 'Priya', text: 'Cabin is booked, Friday to Sunday 🏔️' },
      { who: 'Leo', text: '@ai when should we leave to miss the traffic?' },
      { who: 'Azura', ai: true, text: 'Leave before 3pm on Friday and you skip the worst of it. Want me to put the trip in everyone\'s calendar?' },
      { who: 'Priya', text: 'Yes please!' },
    ],
  },
  {
    id: 'bill',
    label: 'Split a bill',
    lines: [
      { who: 'Sam', text: 'Dinner came to $186 with tip' },
      { who: 'Mia', text: '@ai split it four ways?' },
      { who: 'Azura', ai: true, text: 'That\'s $46.50 each. Mia, Leo and Jon each owe Sam $46.50.' },
      { who: 'Sam', text: 'Perfect, thanks 🙌' },
    ],
  },
  {
    id: 'recall',
    label: 'Remember details',
    lines: [
      { who: 'Jon', text: 'Ordering food for Saturday, anything to avoid?' },
      { who: 'Jon', text: '@ai did anyone mention allergies?' },
      { who: 'Azura', ai: true, text: 'Back in September Ana said she\'s allergic to peanuts, and Kai is vegetarian. Thai without peanut sauce would work for everyone.' },
    ],
  },
];

export interface ReplayState {
  /** Lines fully shown so far. */
  shown: ReplayLine[];
  /** The line being typed or streamed right now, and how much of it is visible. */
  current: ReplayLine | null;
  partial: string;
  typing: boolean;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Plays a scenario like a live chat: people "type" and their message appears, Azura's reply streams in a few
 * characters at a time (as the real app does), then it loops. With reduced motion, everything shows at once.
 */
export function useChatReplay(lines: ReplayLine[], loop = true): ReplayState {
  const [state, setState] = useState<ReplayState>({ shown: [], current: null, partial: '', typing: false });

  useEffect(() => {
    if (prefersReducedMotion()) {
      setState({ shown: lines, current: null, partial: '', typing: false });
      return;
    }
    let cancelled = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    (async () => {
      do {
        const shown: ReplayLine[] = [];
        setState({ shown: [], current: null, partial: '', typing: false });
        await sleep(400);
        for (const line of lines) {
          if (cancelled) return;
          setState({ shown: [...shown], current: line, partial: '', typing: true });
          await sleep(line.ai ? 1100 : 650 + line.text.length * 12);
          if (line.ai) {
            for (let i = 3; i < line.text.length + 3 && !cancelled; i += 3) {
              setState({ shown: [...shown], current: line, partial: line.text.slice(0, i), typing: false });
              await sleep(28);
            }
          }
          shown.push(line);
          if (!cancelled) setState({ shown: [...shown], current: null, partial: '', typing: false });
          await sleep(500);
        }
        await sleep(3500);
      } while (loop && !cancelled);
    })();

    return () => {
      cancelled = true;
    };
  }, [lines, loop]);

  return state;
}

const TypingDots: React.FC = () => (
  <span className="inline-flex gap-1 items-center h-5" aria-hidden>
    <span className="typing-dot" />
    <span className="typing-dot" />
    <span className="typing-dot" />
  </span>
);

/** The replay styled like the app itself (used on the sign-in page). */
export const ChatReplay: React.FC<{ lines: ReplayLine[] }> = ({ lines }) => {
  const { shown, current, partial, typing } = useChatReplay(lines);
  return (
    <ol className="space-y-4 min-h-[300px]" aria-label="Example conversation">
      {shown.map((m, i) => <ReplayRow key={`${i}-${m.text}`} line={m} text={m.text} />)}
      {current && (
        typing
          ? <li className="replay-in pl-4"><span className="block text-[12px] font-medium mb-0.5 text-slate-400">{current.who}</span><TypingDots /></li>
          : <ReplayRow line={current} text={partial} streaming />
      )}
    </ol>
  );
};

export const ReplayRow: React.FC<{ line: ReplayLine; text: string; streaming?: boolean }> = ({ line, text, streaming }) => (
  <li className={`replay-in ${line.ai ? 'border-l-2 border-emerald-400/70 pl-4' : 'pl-4'}`}>
    <span className={`block text-[12px] font-medium mb-0.5 ${line.ai ? 'text-emerald-300' : 'text-slate-400'}`}>{line.who}</span>
    <span className="text-[15px] leading-relaxed text-slate-200">
      {text}
      {streaming && <span className="stream-cursor" aria-hidden />}
    </span>
  </li>
);
