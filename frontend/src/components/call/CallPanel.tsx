import React from 'react';
import { MicOff, Loader2 } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { useCall } from '../../services/callManager';
import type { RoomMember } from '../../types';
import { CallControls } from './CallControls';
import { AzuraButton, AzuraCaptions, AzuraTile } from './AzuraInCall';

interface CallPanelProps {
  roomId: string;
  currentUserId: string;
  members: RoomMember[];
  /** In a direct message: the other person, shown as "Calling…" until they answer. */
  peerName?: string;
}

/** The call strip under the room header, while you're in this room's call. */
export const CallPanel: React.FC<CallPanelProps> = ({ roomId, currentUserId, members, peerName }) => {
  const { active, calls, speaking, links, azuraRooms } = useCall();
  if (!active || active.roomId !== roomId) return null;

  const participants = calls[roomId] ?? [];
  const avatarOf = (userId: string) => members.find((m) => m.userId === userId)?.avatarUrl;
  const waiting = active.direct && participants.length <= 1;

  return (
    <section aria-label="Voice call" className="border-b border-white/[0.08] px-4 md:px-5 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <ul className="flex-1 min-w-0 flex items-center gap-4 overflow-x-auto py-1">
          {active.starting && (
            <li className="flex items-center gap-2 text-[13px] text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" /> Connecting…
            </li>
          )}
          {participants.map((p) => {
            const isMe = p.userId === currentUserId;
            const link = links[p.userId];
            const connecting = !isMe && link !== 'connected';
            return (
              <li key={p.userId} className="flex flex-col items-center gap-1.5 w-16 shrink-0">
                <span
                  className={`relative rounded-full ring-2 ring-offset-2 ring-offset-slate-950 transition-[box-shadow,opacity] duration-150 ${
                    speaking[p.userId] ? 'ring-emerald-400' : 'ring-transparent'
                  } ${connecting ? 'opacity-50' : ''}`}
                >
                  <Avatar name={p.displayName} src={avatarOf(p.userId)} size="lg" />
                  {p.muted && (
                    <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-900 border border-white/10 flex items-center justify-center" title="Muted">
                      <MicOff className="w-3 h-3 text-red-300" aria-label="Muted" />
                    </span>
                  )}
                </span>
                <span className="text-[12px] text-slate-300 truncate max-w-full" title={connecting ? `${p.displayName} (connecting)` : p.displayName}>
                  {isMe ? 'You' : p.displayName}
                </span>
              </li>
            );
          })}
          {azuraRooms[roomId] && <AzuraTile />}
          {waiting && !active.starting && (
            <li className="text-[13px] text-slate-400" role="status">
              Calling {peerName ?? '…'}
            </li>
          )}
        </ul>
        <div className="flex items-center justify-end gap-2">
          <AzuraButton />
          <CallControls active={active} />
        </div>
      </div>
      <AzuraCaptions />
    </section>
  );
};
