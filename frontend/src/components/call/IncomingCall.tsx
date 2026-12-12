import React from 'react';
import { Phone, PhoneOff } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { callManager, useCall } from '../../services/callManager';

/** "X is calling" with answer and decline, top right, while a direct call rings. */
export const IncomingCall: React.FC<{ onAnswered: (roomId: string) => void }> = ({ onAnswered }) => {
  const { incoming } = useCall();
  if (!incoming) return null;
  return (
    <div
      role="alertdialog"
      aria-label={`${incoming.fromName} is calling`}
      className="fixed top-4 right-4 z-50 w-72 rounded-xl border border-white/10 bg-slate-900/95 backdrop-blur shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] p-4 flex items-center gap-3"
    >
      <span className="relative inline-flex">
        <span className="absolute inset-0 rounded-full bg-emerald-400/30 motion-safe:animate-ping" aria-hidden />
        <Avatar name={incoming.fromName} size="lg" />
      </span>
      <div className="flex-1 min-w-0 leading-tight">
        <p className="text-[14px] font-medium text-slate-50 truncate">{incoming.fromName}</p>
        <p className="text-[12px] text-slate-400">Incoming call</p>
      </div>
      <button
        onClick={() => callManager.decline()}
        aria-label="Decline"
        title="Decline"
        className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-red-500/15 text-red-300 hover:bg-red-500/25 focus-visible:outline-2 focus-visible:outline-red-300"
      >
        <PhoneOff className="w-4 h-4" />
      </button>
      <button
        onClick={() => {
          const roomId = callManager.accept();
          if (roomId) onAnswered(roomId);
        }}
        aria-label="Answer"
        title="Answer"
        autoFocus
        className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-emerald-400 text-slate-950 hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
      >
        <Phone className="w-4 h-4" />
      </button>
    </div>
  );
};
