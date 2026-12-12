import React from 'react';
import { Phone, Volume2 } from 'lucide-react';
import { callManager, callsSupported, useCall } from '../../services/callManager';

/** In the room header: start or join this room's call. Hidden while you're already in it. */
export const CallButton: React.FC<{ roomId: string; direct: boolean }> = ({ roomId, direct }) => {
  const { active, calls } = useCall();
  if (active?.roomId === roomId) return null;
  const supported = callsSupported();
  const inCall = calls[roomId] ?? [];
  const join = () => void callManager.join(roomId, { direct });

  if (inCall.length > 0) {
    return (
      <button
        onClick={join}
        disabled={!supported}
        title={supported ? `Join the call: ${inCall.map((p) => p.displayName).join(', ')}` : 'Calls need a browser with microphone access over HTTPS'}
        className="h-8 px-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 text-emerald-300 text-[12px] font-medium hover:bg-emerald-400/10 disabled:opacity-50"
      >
        <Volume2 className="w-3.5 h-3.5" />
        Join call · {inCall.length}
      </button>
    );
  }

  const label = direct ? 'Start a call' : 'Start a voice call';
  return (
    <button
      onClick={join}
      disabled={!supported}
      title={supported ? label : 'Calls need a browser with microphone access over HTTPS'}
      aria-label={label}
      className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 disabled:opacity-40"
    >
      <Phone className="w-4 h-4" />
    </button>
  );
};
