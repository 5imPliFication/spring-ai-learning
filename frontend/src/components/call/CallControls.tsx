import React from 'react';
import { Mic, MicOff, Headphones, HeadphoneOff, PhoneOff } from 'lucide-react';
import { callManager, type ActiveCall } from '../../services/callManager';

const BTN = 'w-9 h-9 inline-flex items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400';

/** Mute, deafen and leave: the same three buttons in the call panel and the sidebar dock. */
export const CallControls: React.FC<{ active: ActiveCall; size?: 'sm' | 'md' }> = ({ active, size = 'md' }) => {
  const icon = size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]';
  const btn = size === 'sm' ? BTN.replace('w-9 h-9', 'w-8 h-8') : BTN;
  const toggled = 'bg-white/[0.08] text-red-300';
  const idle = 'text-slate-300 hover:text-white hover:bg-white/[0.06]';
  return (
    <div className="flex items-center gap-1">
      <button
        onClick={() => callManager.toggleMute()}
        aria-pressed={active.muted}
        aria-label={active.muted ? 'Unmute' : 'Mute'}
        title={active.muted ? 'Unmute' : 'Mute'}
        className={`${btn} ${active.muted ? toggled : idle}`}
      >
        {active.muted ? <MicOff className={icon} /> : <Mic className={icon} />}
      </button>
      <button
        onClick={() => callManager.toggleDeafen()}
        aria-pressed={active.deafened}
        aria-label={active.deafened ? 'Undeafen' : 'Deafen'}
        title={active.deafened ? 'Undeafen' : 'Deafen'}
        className={`${btn} ${active.deafened ? toggled : idle}`}
      >
        {active.deafened ? <HeadphoneOff className={icon} /> : <Headphones className={icon} />}
      </button>
      <button
        onClick={() => callManager.leave()}
        aria-label="Leave call"
        title="Leave call"
        className={`${btn} bg-red-500/15 text-red-300 hover:bg-red-500/25 hover:text-red-200`}
      >
        <PhoneOff className={icon} />
      </button>
    </div>
  );
};
