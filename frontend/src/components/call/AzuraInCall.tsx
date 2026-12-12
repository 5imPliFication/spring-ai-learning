import React, { useEffect } from 'react';
import { Sparkles, Square, X, ArrowUp } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { callManager, useCall } from '../../services/callManager';

const PILL = 'h-9 px-3 inline-flex items-center gap-1.5 rounded-full text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed';

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Azura's tile among the participants. */
export const AzuraTile: React.FC = () => {
  const { azura } = useCall();
  const status = { idle: 'Assistant', listening: 'Listening', thinking: 'Thinking…', speaking: 'Speaking' }[azura.phase];
  return (
    <li className="group flex flex-col items-center gap-1.5 w-16 shrink-0">
      <span
        className={`relative rounded-full ring-2 ring-offset-2 ring-offset-slate-950 transition-[box-shadow] duration-150 ${
          azura.phase === 'speaking' ? 'ring-emerald-400' : azura.phase === 'idle' ? 'ring-transparent' : 'ring-emerald-400/40'
        }`}
      >
        <Avatar isAi size="lg" />
        <button
          onClick={() => callManager.removeAzura()}
          title="Remove Azura from the call"
          aria-label="Remove Azura from the call"
          className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-slate-900 border border-white/10 text-slate-400 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X className="w-3 h-3" />
        </button>
      </span>
      <span className="text-[12px] text-emerald-300 leading-none">Azura</span>
      <span className="text-[11px] text-slate-500 leading-none -mt-0.5">{status}</span>
    </li>
  );
};

/** Add Azura, ask her (press A), send early, or stop her (Esc). */
export const AzuraButton: React.FC = () => {
  const { active, azura, azuraRooms } = useCall();
  const present = !!active && !!azuraRooms[active.roomId];
  const mine = azura.phase === 'listening' && azura.askerName === 'You';
  const blocked = callManager.askBlockedReason();

  useEffect(() => {
    if (!present) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (e.key === 'Escape') {
        const { phase, askerName } = callManager.getState().azura;
        if (phase === 'listening' && askerName === 'You') void callManager.finishAsk(false);
        else if (phase === 'thinking' || phase === 'speaking') callManager.stopAzura();
      } else if ((e.key === 'a' || e.key === 'A') && !e.repeat) {
        e.preventDefault();
        callManager.askAzura();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [present]);

  if (!active || active.starting) return null;

  if (!present) {
    return (
      <button onClick={() => callManager.addAzura()} title="Add Azura to the call"
        className={`${PILL} border border-white/15 text-slate-300 hover:text-white hover:border-white/30`}>
        <Sparkles className="w-4 h-4" />
        <span className="hidden sm:inline">Add Azura</span>
      </button>
    );
  }
  if (mine) {
    return (
      <button onClick={() => void callManager.finishAsk(true)} title="Send now (Esc to cancel)"
        className={`${PILL} bg-emerald-400 text-slate-950 hover:bg-emerald-300`}>
        <span className="w-2 h-2 rounded-full bg-slate-950 motion-safe:animate-pulse" aria-hidden />
        <span className="hidden sm:inline">Listening</span>
        <ArrowUp className="w-4 h-4" aria-label="Send now" />
      </button>
    );
  }
  if (azura.phase === 'thinking' || azura.phase === 'speaking') {
    return (
      <button onClick={() => callManager.stopAzura()} title="Stop Azura (Esc)"
        className={`${PILL} border border-emerald-400/40 text-emerald-300 hover:bg-emerald-400/10`}>
        <Square className="w-3.5 h-3.5" fill="currentColor" />
        <span className="hidden sm:inline">Stop</span>
      </button>
    );
  }
  return (
    <button onClick={() => callManager.askAzura()} disabled={blocked !== null}
      title={blocked ?? 'Ask Azura (A)'}
      className={`${PILL} border border-emerald-400/40 text-emerald-300 hover:bg-emerald-400/10`}>
      <Sparkles className="w-4 h-4" />
      <span className="hidden sm:inline">Ask Azura</span>
      <kbd className="hidden sm:inline text-[10px] font-sans text-emerald-300/70 border border-emerald-400/30 rounded px-1 leading-4">A</kbd>
    </button>
  );
};

/** What was asked and what Azura is saying, under the tiles. */
export const AzuraCaptions: React.FC = () => {
  const { active, azura, azuraRooms } = useCall();
  if (!active || !azuraRooms[active.roomId]) return null;
  const { phase, askerName, question, answer } = azura;
  if (!question && !answer && phase === 'idle') return null;

  return (
    <div className="pt-2 mt-1 border-t border-white/[0.08] text-[13px] leading-relaxed space-y-0.5" aria-live="polite">
      {(question || phase === 'listening') && (
        <p className="text-slate-300">
          <span className="text-slate-500">{askerName ?? 'Someone'}: </span>
          {question || <span className="text-slate-500">listening…</span>}
        </p>
      )}
      {(phase === 'thinking' || answer) && (
        <p className="text-emerald-300">
          <span className="text-emerald-300/60">Azura: </span>
          {answer || <span className="text-emerald-300/60 motion-safe:animate-pulse">thinking…</span>}
        </p>
      )}
      {phase === 'speaking' && (
        <p className="text-[11px] text-slate-500">Mics are off while Azura talks · Esc to stop her</p>
      )}
    </div>
  );
};
