import React from 'react';
import { Hash, Sparkles, Menu, Settings, Lock, EyeOff } from 'lucide-react';
import type { Room } from '../../types';
import { presenceLabel, usePresence } from '../../services/presence';
import { CallButton } from '../call/CallButton';

interface ChatHeaderProps {
  room: Room | null;
  /** In a DM, the other person: their online status replaces the generic subtitle. */
  dmPeerId?: string;
  memberCount?: number;
  isAiTyping: boolean;
  onToggleSidebar?: () => void;
  onOpenSettings?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  room,
  dmPeerId,
  memberCount,
  isAiTyping,
  onToggleSidebar,
  onOpenSettings,
}) => {
  const peer = usePresence(dmPeerId);
  if (!room) return null;
  const peerStatus = room.type === 'DIRECT' ? presenceLabel(peer) : null;

  const subtitle = room.type === 'DIRECT'
    ? peerStatus ?? 'Direct message'
    : memberCount ? `${memberCount} ${memberCount === 1 ? 'member' : 'members'}` : 'Room';

  return (
    <header className="h-14 border-b border-slate-800 px-4 md:px-5 flex items-center justify-between flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        {onToggleSidebar && (
          <button onClick={onToggleSidebar} aria-label="Open menu"
            className="md:hidden -ml-1.5 p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800">
            <Menu className="w-5 h-5" />
          </button>
        )}
        <span className="text-slate-500 shrink-0" aria-hidden>
          {room.type === 'DIRECT' ? null : room.isPrivate ? <EyeOff className="w-4 h-4" /> : room.isProtected ? <Lock className="w-4 h-4" /> : <Hash className="w-4 h-4" />}
        </span>
        <div className="min-w-0 leading-tight">
          <h1 className="text-[15px] font-semibold text-slate-50 truncate">{room.name}</h1>
          <p className="text-[12px] text-slate-500 flex items-center gap-1.5 truncate">
            {room.type === 'DIRECT' && peer?.online && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden />}
            {subtitle}
            {room.isPrivate && room.type !== 'DIRECT' && <span>· Private</span>}
            {room.isProtected && <span>· Password protected</span>}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isAiTyping && (
          <span role="status" className="text-[12px] text-emerald-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Azura is replying
          </span>
        )}
        <CallButton roomId={room.id} direct={room.type === 'DIRECT'} />
        {onOpenSettings && (
          <button onClick={onOpenSettings} title="Room settings" aria-label="Room settings"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800">
            <Settings className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
};
