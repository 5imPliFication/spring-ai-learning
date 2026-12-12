import React from 'react';
import { useCall } from '../../services/callManager';
import { CallControls } from './CallControls';

/** Bottom of the sidebar while in a call: where you are, and the controls, from any room. */
export const CallDock: React.FC<{ roomName?: string; onOpenRoom: (roomId: string) => void }> = ({ roomName, onOpenRoom }) => {
  const { active, calls } = useCall();
  if (!active) return null;
  const count = calls[active.roomId]?.length ?? 0;
  return (
    <div className="px-3 py-2 border-t border-white/[0.08] flex items-center gap-2">
      <button
        onClick={() => onOpenRoom(active.roomId)}
        className="flex-1 min-w-0 text-left leading-tight rounded-md px-1 py-0.5 hover:bg-white/[0.04]"
        title="Open the call's room"
      >
        <span className="block text-[12px] font-medium text-emerald-300">{active.starting ? 'Connecting…' : 'Voice connected'}</span>
        <span className="block text-[12px] text-slate-500 truncate">
          {roomName ?? 'Call'}{count > 0 ? ` · ${count}` : ''}
        </span>
      </button>
      <CallControls active={active} size="sm" />
    </div>
  );
};
