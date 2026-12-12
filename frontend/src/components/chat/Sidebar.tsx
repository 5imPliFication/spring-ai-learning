import React, { useState, useEffect, useRef } from 'react';
import type { Room, User, Friend, NotificationMode } from '../../types';
import { friendApi } from '../../services/api';
import { Avatar } from '../ui/Avatar';
import { presenceLabel, seedPresence, usePresence } from '../../services/presence';
import { NotificationBell } from '../notifications/NotificationBell';
import { FriendContextMenu } from '../friends/FriendContextMenu';
import { useCall } from '../../services/callManager';
import { CallDock } from '../call/CallDock';
import {
  Hash, Plus, LogOut, Search, X, Users, ShieldAlert, Lock, Compass,
  EyeOff, AtSign, BellOff, BellRing, Volume2,
} from 'lucide-react';

const ICON_BTN = 'p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800';
const ICON_BTN_SM = 'p-1 rounded text-slate-500 hover:text-slate-100 hover:bg-slate-800';

const SectionHeader: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="flex items-center justify-between px-2 pt-4 pb-1">
    <h2 className="text-[12px] font-medium text-slate-500">{title}</h2>
    <div className="flex items-center gap-0.5">{children}</div>
  </div>
);

interface SidebarProps {
  user: User;
  rooms: Room[];
  activeRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
  onOpenCreateRoom: () => void;
  onOpenDiscoverRooms: () => void;
  onOpenProfile: () => void;
  onOpenFriends: () => void;
  onOpenAdmin?: () => void;
  onLogout: () => void;
  onCloseMobile?: () => void;
  friendsRefreshKey?: number;
  onUpdateNotificationMode?: (roomId: string, mode: NotificationMode) => void;
  onViewProfile?: (userId: string) => void;
}

const MODE_OPTIONS: {
  value: NotificationMode;
  label: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  { value: 'ALL', label: 'All messages', description: 'Notify me about everything', icon: <BellRing className="w-3.5 h-3.5" /> },
  { value: 'MENTIONS_ONLY', label: 'Mentions only', description: 'Only when someone tags me', icon: <AtSign className="w-3.5 h-3.5" /> },
  { value: 'MUTED', label: 'Mute', description: 'Never notify me', icon: <BellOff className="w-3.5 h-3.5" /> },
];

interface RoomMenuState {
  roomId: string;
  roomName: string;
  currentMode: NotificationMode;
  x: number;
  y: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  rooms,
  activeRoomId,
  onSelectRoom,
  onOpenCreateRoom,
  onOpenDiscoverRooms,
  onOpenProfile,
  onOpenFriends,
  onOpenAdmin,
  onLogout,
  onCloseMobile,
  friendsRefreshKey = 0,
  onUpdateNotificationMode,
  onViewProfile,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [friendsList, setFriendsList] = useState<Friend[]>([]);
  const [dmLoadingId, setDmLoadingId] = useState<string | null>(null);
  const [roomMenu, setRoomMenu] = useState<RoomMenuState | null>(null);
  const [friendMenu, setFriendMenu] = useState<{ friend: Friend; x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadFriendsPreview();
  }, [friendsRefreshKey]);

  useEffect(() => {
    if (!roomMenu) return;
    const closeOnClick = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setRoomMenu(null);
    };
    const closeOnEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRoomMenu(null);
    };
    window.addEventListener('click', closeOnClick);
    window.addEventListener('contextmenu', closeOnClick);
    window.addEventListener('keydown', closeOnEsc);
    return () => {
      window.removeEventListener('click', closeOnClick);
      window.removeEventListener('contextmenu', closeOnClick);
      window.removeEventListener('keydown', closeOnEsc);
    };
  }, [roomMenu]);

  const handleSetMode = (mode: NotificationMode) => {
    if (roomMenu && onUpdateNotificationMode) {
      onUpdateNotificationMode(roomMenu.roomId, mode);
    }
    setRoomMenu(null);
  };

  const openRoomMenu = (e: React.MouseEvent, room: Room) => {
    if (!onUpdateNotificationMode) return;
    e.preventDefault();
    e.stopPropagation();
    setRoomMenu({
      roomId: room.id,
      roomName: room.name,
      currentMode: room.notificationMode ?? 'ALL',
      x: Math.min(e.clientX, window.innerWidth - 232),
      y: Math.min(e.clientY, window.innerHeight - 180),
    });
  };

  const openFriendMenu = (e: React.MouseEvent, friend: Friend) => {
    e.preventDefault();
    e.stopPropagation();
    setFriendMenu({
      friend,
      x: Math.min(e.clientX, window.innerWidth - 220),
      y: Math.min(e.clientY, window.innerHeight - 280),
    });
  };

  const handleFriendUnfriended = (friendId: string) => {
    setFriendsList((prev) => prev.filter((f) => f.friendId !== friendId));
  };

  const loadFriendsPreview = async () => {
    try {
      const data = await friendApi.getFriends();
      seedPresence(data.map((f) => ({ userId: f.friendId, online: f.online, lastSeenAt: f.lastSeenAt })));
      setFriendsList(data);
    } catch (err) {
      console.error('Failed to load sidebar friends preview:', err);
    }
  };

  const { calls, active: activeCall } = useCall();
  const callRoom = activeCall ? rooms.find((r) => r.id === activeCall.roomId) : undefined;

  const filteredRooms = rooms
    .filter((r) => r.type !== 'DIRECT')
    .filter((r) => r.name.toLowerCase().includes(searchTerm.toLowerCase()));

  const handleStartDM = async (friendId: string) => {
    if (dmLoadingId) return;
    setDmLoadingId(friendId);
    try {
      const dmRoom = await friendApi.getOrCreateDM(friendId);
      onSelectRoom(dmRoom.id);
    } catch (err) {
      console.error('Failed to start DM:', err);
    } finally {
      setDmLoadingId(null);
    }
  };

  return (
    <aside className="w-72 h-full bg-slate-900 border-r border-slate-800 flex flex-col flex-shrink-0 select-none">
      {/* Room notification mode context menu */}
      {roomMenu && (
        <div
          ref={menuRef}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-50 w-56 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl overflow-hidden"
          style={{ left: roomMenu.x, top: roomMenu.y }}
        >
          <div className="px-3 py-2 border-b border-slate-800">
            <span className="text-[11px] font-bold text-white truncate block">#{roomMenu.roomName}</span>
            <span className="text-[10px] text-slate-500">Notifications</span>
          </div>
          <div className="py-1">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => handleSetMode(opt.value)}
                className={`w-full flex items-center gap-2 px-3 py-2 text-left transition-colors ${
                  roomMenu.currentMode === opt.value
                    ? 'bg-blue-600/20 text-blue-300'
                    : 'text-slate-300 hover:bg-slate-900'
                }`}
              >
                {opt.icon}
                <span className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold">{opt.label}</span>
                  <span className="text-[10px] text-slate-500 truncate">{opt.description}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* App header: wordmark, notifications, admin */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
        <span className="text-[15px] font-semibold tracking-tight text-slate-100">Azura</span>
        <div className="flex items-center gap-1">
          {user?.role?.toUpperCase() === 'ADMIN' && onOpenAdmin && (
            <button onClick={onOpenAdmin} title="Admin dashboard" aria-label="Admin dashboard" className={ICON_BTN}>
              <ShieldAlert className="w-4 h-4" />
            </button>
          )}
          <NotificationBell onOpenFriends={onOpenFriends} onOpenRoom={onSelectRoom} />
          {onCloseMobile && (
            <button onClick={onCloseMobile} aria-label="Close menu" className={`md:hidden ${ICON_BTN}`}>
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="px-3 pt-3">
        <label className="relative block">
          <span className="sr-only">Find a room</span>
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Find a room"
            className="w-full bg-slate-950 border border-slate-800 rounded-md pl-8 pr-3 py-1.5 text-[13px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </label>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {/* Rooms: the main navigation, so they come first */}
        <SectionHeader title="Rooms">
          <button onClick={onOpenDiscoverRooms} title="Browse public rooms" aria-label="Browse public rooms" className={ICON_BTN_SM}>
            <Compass className="w-3.5 h-3.5" />
          </button>
          <button onClick={onOpenCreateRoom} title="Create a room" aria-label="Create a room" className={ICON_BTN_SM}>
            <Plus className="w-3.5 h-3.5" />
          </button>
        </SectionHeader>
        {filteredRooms.length === 0 ? (
          <p className="px-2 py-2 text-[12px] leading-relaxed text-slate-500">
            {searchTerm ? 'No rooms match that name.' : (
              <>You haven't joined a room yet. <button onClick={onOpenDiscoverRooms} className="text-blue-400 hover:underline">Browse public rooms</button> or <button onClick={onOpenCreateRoom} className="text-blue-400 hover:underline">create one</button>.</>
            )}
          </p>
        ) : (
          <ul className="space-y-px">
            {filteredRooms.map((room) => {
              const isActive = room.id === activeRoomId;
              const isMuted = room.notificationMode === 'MUTED';
              const isMentionsOnly = room.notificationMode === 'MENTIONS_ONLY';
              const unread = room.unreadCount ?? 0;
              const showBadge = !isMuted && unread > 0;
              return (
                <li key={room.id}>
                  <button
                    onClick={() => onSelectRoom(room.id)}
                    onContextMenu={(e) => openRoomMenu(e, room)}
                    aria-current={isActive ? 'page' : undefined}
                    title={isMuted ? `${room.name} (muted)` : 'Right-click for notification options'}
                    className={`w-full flex items-center gap-2 h-8 px-2 rounded-md text-[13px] text-left ${
                      isActive
                        ? 'bg-slate-800 text-slate-50 font-medium'
                        : showBadge
                          ? 'text-slate-100 font-medium hover:bg-slate-800/60'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="w-4 flex justify-center shrink-0 text-slate-500" aria-hidden>
                      {room.isPrivate ? <EyeOff className="w-3.5 h-3.5" /> : room.isProtected ? <Lock className="w-3.5 h-3.5" /> : <Hash className="w-3.5 h-3.5" />}
                    </span>
                    <span className={`truncate flex-1 ${isMuted && !isActive ? 'opacity-60' : ''}`}>{room.name}</span>
                    {(calls[room.id]?.length ?? 0) > 0 && (
                      <span
                        className="flex items-center gap-0.5 text-[11px] text-emerald-300 shrink-0"
                        title={`In the call: ${calls[room.id].map((p) => p.displayName).join(', ')}`}
                        aria-label={`${calls[room.id].length} in the call`}
                      >
                        <Volume2 className="w-3 h-3" />
                        {calls[room.id].length}
                      </span>
                    )}
                    {isMuted && !isActive && <BellOff className="w-3 h-3 text-slate-500 shrink-0" aria-label="Muted" />}
                    {showBadge && (
                      <span
                        aria-label={`${unread} unread${isMentionsOnly ? ' mentions' : ''}`}
                        className="flex items-center gap-0.5 px-1.5 min-w-[18px] h-[18px] justify-center rounded-full bg-blue-600 text-white text-[10px] font-semibold shrink-0"
                      >
                        {isMentionsOnly && <AtSign className="w-2.5 h-2.5" />}
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Direct messages: one entry per friend */}
        <SectionHeader title="Direct messages">
          <button onClick={onOpenFriends} title="Friends and requests" aria-label="Friends and requests" className={ICON_BTN_SM}>
            <Users className="w-3.5 h-3.5" />
          </button>
        </SectionHeader>
        {friendsList.length === 0 ? (
          <p className="px-2 py-2 text-[12px] leading-relaxed text-slate-500">
            <button onClick={onOpenFriends} className="text-blue-400 hover:underline">Add a friend</button> to message them directly.
          </p>
        ) : (
          <ul className="space-y-px">
            {friendsList.map((f) => (
              <li key={f.id}>
                <button
                  onClick={() => handleStartDM(f.friendId)}
                  onContextMenu={(e) => openFriendMenu(e, f)}
                  disabled={dmLoadingId === f.friendId}
                  title={`Message ${f.friendDisplayName}`}
                  className="w-full flex items-center gap-2 h-8 px-2 rounded-md text-[13px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 disabled:opacity-60 disabled:cursor-wait text-left"
                >
                  <FriendAvatar friend={f} />
                  <span className="truncate flex-1">{f.friendDisplayName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CallDock
        roomName={callRoom ? (callRoom.type === 'DIRECT' ? callRoom.name : `#${callRoom.name}`) : undefined}
        onOpenRoom={onSelectRoom}
      />

      {/* You: profile and sign out, where people look for them */}
      <div className="p-2 border-t border-slate-800 flex items-center gap-1">
        <button
          onClick={onOpenProfile}
          title="Profile and settings"
          className="flex-1 min-w-0 flex items-center gap-2.5 p-1.5 rounded-md hover:bg-slate-800/60 text-left"
        >
          <Avatar name={user.displayName} src={user.avatarUrl} size="sm" />
          <span className="min-w-0 flex flex-col leading-tight">
            <span className="text-[13px] font-medium text-slate-100 truncate">{user.displayName}</span>
            <span className="text-[11px] text-slate-500 truncate">@{user.username}</span>
          </span>
        </button>
        <button onClick={onLogout} title="Sign out" aria-label="Sign out" className={ICON_BTN}>
          <LogOut className="w-4 h-4" />
        </button>
      </div>
      {/* Friend context menu */}
      {friendMenu && (
        <FriendContextMenu
          friend={friendMenu.friend}
          x={friendMenu.x}
          y={friendMenu.y}
          onClose={() => setFriendMenu(null)}
          onViewProfile={(userId) => { onViewProfile?.(userId); setFriendMenu(null); }}
          onUnfriend={handleFriendUnfriended}
          showMessageOption
          onMessage={(friendId) => handleStartDM(friendId)}
        />
      )}
    </aside>
  );
};


/** A friend's avatar with a live presence dot. */
const FriendAvatar: React.FC<{ friend: Friend }> = ({ friend }) => {
  const presence = usePresence(friend.friendId);
  return (
    <span title={presenceLabel(presence) ?? undefined} className="inline-flex shrink-0">
      <Avatar name={friend.friendDisplayName} src={friend.friendAvatarUrl} size="xxs" online={presence?.online} />
    </span>
  );
};
