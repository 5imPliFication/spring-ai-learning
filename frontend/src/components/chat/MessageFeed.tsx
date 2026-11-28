import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Message, RoomMember, Friend } from '../../types';
import { MessageItem } from './MessageItem';
import { seenByMessage } from './chatEvents';
import { Avatar } from '../ui/Avatar';
import { Loader2, MessageSquare, Sparkles } from 'lucide-react';

const GROUP_WINDOW_MS = 5 * 60 * 1000;

interface MessageFeedProps {
  messages: Message[];
  currentUserId: string;
  isAiTyping: boolean;
  roomOwnerId?: string;
  currentUserRole?: string;
  members?: RoomMember[];
  mentionedMessageIds?: Set<number>;
  /** Older history exists; scrolling near the top calls onLoadOlder. */
  hasMoreHistory?: boolean;
  isLoadingOlder?: boolean;
  onLoadOlder?: () => void;
  /** Read receipts: member id to newest seen message id. */
  readState?: Record<string, number>;
  /** DMs say "Seen" under your message instead of showing one avatar. */
  isDirect?: boolean;
  /** Called with the newest message id while the reader is at the bottom of a visible, focused tab. */
  onReadUpTo?: (messageId: number) => void;
  onReply?: (message: Message) => void;
  onDelete?: (messageId: number) => void;
  friends?: Friend[];
  onViewProfile?: (userId: string) => void;
  onUnfriend?: (friendId: string) => void;
}

/** Start loading the previous page this close (px) to the top, so it's usually there before the reader is. */
const LOAD_OLDER_THRESHOLD_PX = 200;

interface GroupedMessage extends Message {
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
}

const timeGapMs = (a: string, b: string): number =>
  new Date(b).getTime() - new Date(a).getTime();

const groupMessages = (messages: Message[]): GroupedMessage[] =>
  messages.map((msg, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];

    const isFirstInGroup = !prev || prev.senderId !== msg.senderId
      || timeGapMs(prev.createdAt, msg.createdAt) > GROUP_WINDOW_MS;
    const isLastInGroup = !next || next.senderId !== msg.senderId
      || timeGapMs(msg.createdAt, next.createdAt) > GROUP_WINDOW_MS;

    return { ...msg, isFirstInGroup, isLastInGroup };
  });

export const MessageFeed: React.FC<MessageFeedProps> = ({
  messages,
  currentUserId,
  isAiTyping,
  roomOwnerId,
  currentUserRole,
  members = [],
  mentionedMessageIds,
  hasMoreHistory = false,
  isLoadingOlder = false,
  onLoadOlder,
  readState,
  isDirect = false,
  onReadUpTo,
  onReply,
  onDelete,
  friends = [],
  onViewProfile,
  onUnfriend,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  const grouped = useMemo(() => groupMessages(messages), [messages]);
  const memberUsernames = useMemo(() => members.map((m) => m.username), [members]);
  const seenBy = useMemo(
    () => (readState ? seenByMessage(messages, readState, currentUserId) : new Map<number, string[]>()),
    [messages, readState, currentUserId],
  );
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);

  // Follow new messages only while the reader is at (or near) the bottom, so scrolling up to read
  // history isn't yanked back down by every streamed update.
  const containerRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  const maybeLoadOlder = () => {
    const el = containerRef.current;
    if (!el || !hasMoreHistory || isLoadingOlder || !onLoadOlder) return;
    if (el.scrollTop < LOAD_OLDER_THRESHOLD_PX) onLoadOlder();
  };

  /** Reading = looking at the bottom of the feed in a visible, focused tab. */
  const reportReadIfAtBottom = () => {
    if (!onReadUpTo || !stickToBottomRef.current) return;
    if (typeof document !== 'undefined' && (document.visibilityState !== 'visible' || !document.hasFocus())) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].id > 0) {
        onReadUpTo(messages[i].id);
        return;
      }
    }
  };
  const reportReadRef = useRef(reportReadIfAtBottom);
  reportReadRef.current = reportReadIfAtBottom;

  // Coming back to the tab counts as reading what arrived meanwhile.
  useEffect(() => {
    const onVisible = () => reportReadRef.current();
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    maybeLoadOlder();
    reportReadIfAtBottom();
  };

  // When older messages are prepended, keep what the reader was looking at in place:
  // grow scrollTop by exactly the height that was added above it. Runs before paint, so nothing jumps.
  const prevEdgesRef = useRef<{ firstId?: number; lastId?: number; scrollHeight: number; scrollTop: number }>({
    scrollHeight: 0,
    scrollTop: 0,
  });
  const prependedRef = useRef(false);
  useLayoutEffect(() => {
    const el = containerRef.current;
    const prev = prevEdgesRef.current;
    const firstId = messages[0]?.id;
    const lastId = messages[messages.length - 1]?.id;
    prependedRef.current = !!el && prev.firstId != null && firstId !== prev.firstId && lastId === prev.lastId
      && messages.some((m) => m.id === prev.firstId);
    if (el && prependedRef.current) {
      el.scrollTop = prev.scrollTop + (el.scrollHeight - prev.scrollHeight);
    }
    prevEdgesRef.current = {
      firstId,
      lastId,
      scrollHeight: el?.scrollHeight ?? 0,
      scrollTop: el?.scrollTop ?? 0,
    };
  });

  // Record the scroll position continuously so the prepend math uses the value from just before the update.
  const recordScroll = () => {
    const el = containerRef.current;
    if (el) prevEdgesRef.current = { ...prevEdgesRef.current, scrollHeight: el.scrollHeight, scrollTop: el.scrollTop };
  };

  useEffect(() => {
    if (prependedRef.current) return; // older history, not a new message: don't autoscroll
    const last = messages[messages.length - 1];
    const sentByMe = last?.senderId === currentUserId && !last?.streaming;
    if (!stickToBottomRef.current && !sentByMe) return;
    // Smooth scrolling on every ~75ms stream update stutters; jump instead while a reply is streaming.
    bottomRef.current?.scrollIntoView({ behavior: last?.streaming ? 'auto' : 'smooth' });
    stickToBottomRef.current = true;
    reportReadRef.current();
  }, [messages, isAiTyping, currentUserId]);

  // A first page that doesn't fill the screen can't be scrolled, so fetch more until it does (or history ends).
  useEffect(() => {
    const el = containerRef.current;
    if (el && el.scrollHeight <= el.clientHeight) maybeLoadOlder();
  });

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500">
        <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-3">
          <MessageSquare className="w-6 h-6 text-slate-400" />
        </div>
        <p className="text-sm font-medium text-slate-400 mb-1">No messages yet</p>
        <p className="text-xs text-slate-500 max-w-xs">
          Start the conversation or type <code className="text-emerald-400 font-mono">@ai</code> to ask Azura something!
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onScroll={() => { handleScroll(); recordScroll(); }}
      className="flex-1 overflow-y-auto p-6"
      data-testid="message-feed"
    >
      {isLoadingOlder && (
        <div className="flex justify-center py-2 text-slate-500" role="status" aria-label="Loading older messages">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      )}
      {!hasMoreHistory && messages.length > 0 && onLoadOlder && (
        <p className="text-center text-[11px] text-slate-600 py-2">Beginning of conversation</p>
      )}
      {grouped.map((msg, i) => {
        const canDelete =
          msg.senderId === currentUserId ||
          (roomOwnerId && roomOwnerId === currentUserId) ||
          currentUserRole === 'ADMIN';
        const readers = seenBy.get(msg.id);
        return (
          <React.Fragment key={msg.streamId ?? msg.id ?? i}>
          <MessageItem
            message={msg}
            isSelf={msg.senderId === currentUserId}
            isFirstInGroup={msg.isFirstInGroup}
            isLastInGroup={msg.isLastInGroup}
            canDelete={canDelete}
            memberUsernames={memberUsernames}
            mentionsMe={mentionedMessageIds?.has(msg.id) ?? false}
            currentUserId={currentUserId}
            onReply={onReply}
            onDelete={onDelete}
            friends={friends}
            onViewProfile={onViewProfile}
            onUnfriend={onUnfriend}
          />
          {readers && (
            <SeenBy
              readers={readers.map((id) => membersById.get(id)).filter((m): m is RoomMember => !!m)}
              label={isDirect && msg.senderId === currentUserId ? 'Seen' : undefined}
            />
          )}
          </React.Fragment>
        );
      })}

      {isAiTyping && (
        <div className="flex gap-3 max-w-[85%] md:max-w-[75%] my-2">
          <Avatar name="Azura" isAi size="md" />
          <div className="flex flex-col">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                Azura
                <Sparkles className="w-3 h-3 text-emerald-400" />
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                AI
              </span>
            </div>
            <div className="bg-slate-900 border border-emerald-500/20 text-slate-100 rounded-2xl rounded-tl-xs px-4 py-3 shadow-lg flex items-center gap-1.5 w-fit">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
};

const MAX_SEEN_AVATARS = 5;

/** Small avatars of the members whose newest seen message is this one. */
const SeenBy: React.FC<{ readers: RoomMember[]; label?: string }> = ({ readers, label }) => {
  if (readers.length === 0) return null;
  const shown = readers.slice(0, MAX_SEEN_AVATARS);
  const extra = readers.length - shown.length;
  const names = readers.map((r) => r.displayName).join(', ');
  return (
    <div className="flex justify-end items-center gap-1 -mt-1 mb-2 pr-1" title={`Seen by ${names}`} aria-label={`Seen by ${names}`}>
      {label && <span className="text-[10px] text-slate-500 mr-1">{label}</span>}
      <div className="flex -space-x-1">
        {shown.map((r) => (
          <span key={r.userId} className="rounded-full ring-1 ring-slate-950">
            <Avatar name={r.displayName} src={r.avatarUrl} size="xxs" />
          </span>
        ))}
      </div>
      {extra > 0 && <span className="text-[10px] text-slate-500 ml-1">+{extra}</span>}
    </div>
  );
};
