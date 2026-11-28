import React, { useState } from 'react';
import type { Message, Friend } from '../../types';
import { Avatar } from '../ui/Avatar';
import { CornerUpLeft, Trash2, FileText, Download } from 'lucide-react';
import { FriendContextMenu } from '../friends/FriendContextMenu';
import { ActionCard } from './ActionCard';

interface MessageItemProps {
  message: Message;
  isSelf: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  canDelete?: boolean;
  memberUsernames?: string[];
  mentionsMe?: boolean;
  currentUserId?: string;
  onReply?: (message: Message) => void;
  onDelete?: (messageId: number) => void;
  friends?: Friend[];
  onViewProfile?: (userId: string) => void;
  onUnfriend?: (friendId: string) => void;
}

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const MentionText: React.FC<{ content: string; usernames: string[] }> = ({ content, usernames }) => {
  if (!content || usernames.length === 0) return <>{content}</>;
  const regex = new RegExp(`(@(?:${usernames.map(escapeRegex).join('|')}))(?![a-zA-Z0-9_.-])`, 'gi');
  const parts = content.split(regex);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span
            key={i}
            className="text-blue-300 font-medium"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

const QuoteBlock: React.FC<{ message: Message }> = ({ message }) => {
  if (!message.replyToId) return null;
  return (
    <div className="flex flex-col gap-0.5 mb-1 pl-2.5 py-0.5 border-l-2 border-slate-600 max-w-full overflow-hidden">
      <span className="text-[11px] font-medium text-slate-400">
        {message.replyToSenderName ? `Reply to ${message.replyToSenderName}` : 'Reply'}
      </span>
      {message.replyToContent ? (
        <span className="text-[12px] text-slate-500 line-clamp-2 whitespace-pre-wrap break-words">
          {message.replyToContent}
        </span>
      ) : (
        <span className="text-xs text-slate-500 italic">Message deleted</span>
      )}
    </div>
  );
};

const fileNameFromUrl = (url: string): string => {
  try {
    const name = decodeURIComponent(url.split('/').pop() || '');
    const cleaned = name.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/, '');
    return cleaned || 'file';
  } catch {
    return 'file';
  }
};

const isVideoUrl = (url: string): boolean => {
  return /\.(mp4|webm|mov|m4v|ogg|ogv)$/i.test(url.split('?')[0]);
};

const MediaContent: React.FC<{ message: Message }> = ({ message }) => {
  const { mediaUrl, messageType, content } = message;
  if (!mediaUrl) return null;

  if (messageType === 'IMAGE') {
    return (
      <a href={mediaUrl} target="_blank" rel="noreferrer" className="block">
        <img
          src={mediaUrl}
          alt={content || 'Image'}
          loading="lazy"
          className="max-w-full max-h-80 rounded-xl object-cover bg-black/30"
        />
      </a>
    );
  }

  if (messageType === 'AUDIO') {
    return (
      <audio controls src={mediaUrl} className="w-64 max-w-full h-10" preload="metadata">
        Your browser does not support audio playback.
      </audio>
    );
  }

  if (isVideoUrl(mediaUrl)) {
    return (
      <video controls src={mediaUrl} className="max-w-full max-h-80 rounded-xl bg-black/30" preload="metadata">
        Your browser does not support video playback.
      </video>
    );
  }

  return (
    <a
      href={mediaUrl}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/50 border border-slate-700/60 hover:border-slate-500 transition-colors max-w-xs"
    >
      <div className="w-10 h-10 rounded-lg bg-slate-800 flex items-center justify-center text-slate-300 shrink-0">
        <FileText className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <span className="text-xs font-medium text-slate-200 truncate block">{fileNameFromUrl(mediaUrl)}</span>
        <span className="text-[10px] text-slate-500">Click to open</span>
      </div>
      <Download className="w-4 h-4 text-slate-400 shrink-0" />
    </a>
  );
};

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  isSelf,
  isFirstInGroup,
  isLastInGroup,
  canDelete = false,
  memberUsernames = [],
  mentionsMe = false,
  currentUserId,
  onReply,
  onDelete,
  onViewProfile,
  onUnfriend,
}) => {
  const isAi = message.senderId === 'ai-bot';
  const showTime = isLastInGroup;
  const margin = isFirstInGroup ? 'mt-2' : 'mt-0.5';
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const isDeleted = message.deleted;

  const formatTime = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      return '';
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSelf || isAi) return;
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 220),
      y: Math.min(e.clientY, window.innerHeight - 280),
    });
  };

  const actions = (
    <div className="absolute -top-3 right-0 z-10 hidden group-hover:flex group-focus-within:flex items-center rounded-md bg-slate-900 border border-slate-700 p-0.5 shadow-lg shadow-black/30">
      {onReply && !isDeleted && (
        <button
          onClick={() => onReply(message)}
          className="px-2 py-1 rounded hover:bg-slate-800 text-slate-300 hover:text-slate-50 text-[12px] flex items-center gap-1"
        >
          <CornerUpLeft className="w-3.5 h-3.5" />
          Reply
        </button>
      )}
      {onDelete && canDelete && (
        <button
          onClick={() => onDelete(message.id)}
          className="px-2 py-1 rounded hover:bg-red-500/15 text-slate-300 hover:text-red-300 text-[12px] flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>
      )}
    </div>
  );

  if (isDeleted) {
    if (isSelf) {
      return (
        <div className={`flex flex-col items-end ${margin} group relative`}>
          {actions}
          <div className="max-w-[75%] md:max-w-[65%] text-slate-500 italic border border-dashed border-slate-700 rounded-xl px-3.5 py-2 text-[13px]">
            Message deleted
          </div>
          {showTime && (
            <span className="text-[10px] text-slate-500 mt-1 mr-1 opacity-0 group-hover:opacity-100 transition-opacity">
              {formatTime(message.createdAt)}
            </span>
          )}
        </div>
      );
    }
    return (
      <div className={`flex gap-3 max-w-[75%] md:max-w-[65%] ${margin} group relative`}>
        {actions}
        {isFirstInGroup ? <Avatar name={message.senderName} size="md" /> : <div className="w-9 shrink-0" />}
        <div className="flex flex-col">
          {isFirstInGroup && (
            <span className="text-[12px] font-medium text-slate-500 mb-1">{message.senderName}</span>
          )}
          <div className="text-slate-500 italic border border-dashed border-slate-700 rounded-xl px-3.5 py-2 text-[13px]">
            Message deleted
          </div>
        </div>
      </div>
    );
  }

  if (isSelf) {
    return (
      <div className={`flex flex-col items-end ${margin} group relative`}>
        {actions}
        <QuoteBlock message={message} />
        <div
          className={`max-w-[75%] md:max-w-[65%] bg-blue-950 text-slate-50 border border-blue-900 rounded-xl rounded-tr-sm px-3.5 py-2 text-[14px] leading-relaxed ${
            mentionsMe ? 'ring-2 ring-amber-400/70' : ''
          }`}
        >
          {message.mediaUrl && <MediaContent message={message} />}
          {message.content && (
            <div className={`word-break whitespace-pre-wrap ${message.mediaUrl ? 'mt-1.5' : ''}`}>
              <MentionText content={message.content} usernames={memberUsernames} />
            </div>
          )}
        </div>
        {showTime && (
          <span className="text-[10px] text-slate-500 mt-1 mr-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {formatTime(message.createdAt)}
          </span>
        )}
      </div>
    );
  }

  if (isAi) {
    // Azura's replies read as a distinct voice rather than another bubble: a glacier rule, its name, roomier text.
    return (
      <div className={`flex gap-3 max-w-[min(100%,72ch)] ${margin} group relative`}>
        {/* No reply/delete until the streamed reply is saved and has a real id */}
        {!message.streaming && actions}
        {isFirstInGroup ? <Avatar name="Azura" isAi size="md" /> : <div className="w-9 shrink-0" />}
        <div className="flex flex-col min-w-0">
          {isFirstInGroup && (
            <span className="text-[12px] font-medium text-emerald-300 mb-1">
              Azura <span className="text-slate-500 font-normal">AI assistant</span>
            </span>
          )}
          <QuoteBlock message={message} />
          <div
            className={`border-l-2 pl-3.5 py-0.5 text-slate-100 text-[15px] leading-[1.65] ${
              mentionsMe ? 'border-amber-400' : 'border-emerald-400/60'
            }`}
          >
            {message.mediaUrl && <MediaContent message={message} />}
            {(message.content || message.streaming) && (
              <div className="whitespace-pre-wrap" aria-live={message.streaming ? 'polite' : undefined}>
                <MentionText content={message.content} usernames={memberUsernames} />
                {message.streaming && <span className="stream-cursor" aria-hidden="true" />}
              </div>
            )}
            {message.actionCard && (
              <div className="mt-3">
                <ActionCard card={message.actionCard} currentUserId={currentUserId || ''} />
              </div>
            )}
            {message.messageType === 'ACTION_CARD' && !message.actionCard && (
              <div className="mt-1.5 text-[13px] text-slate-500 italic">
                This calendar action has already expired or been resolved.
              </div>
            )}
          </div>
          {showTime && (
            <span className="text-[11px] text-slate-500 mt-1 opacity-0 group-hover:opacity-100">
              {formatTime(message.createdAt)}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex gap-3 max-w-[75%] md:max-w-[65%] ${margin} group relative`}
      onContextMenu={handleContextMenu}
    >
      {actions}
      {isFirstInGroup ? <Avatar name={message.senderName} size="md" /> : <div className="w-9 shrink-0" />}
      <div className="flex flex-col">
        {isFirstInGroup && (
          <span className="text-[12px] font-medium text-slate-300 mb-1">{message.senderName}</span>
        )}
        <QuoteBlock message={message} />
        <div
          className={`bg-slate-800 text-slate-100 rounded-xl rounded-tl-sm px-3.5 py-2 text-[14px] leading-relaxed ${
            mentionsMe ? 'ring-2 ring-amber-400/70' : ''
          }`}
        >
          {message.mediaUrl && <MediaContent message={message} />}
          {message.content && (
            <div className={`word-break whitespace-pre-wrap ${message.mediaUrl ? 'mt-1.5' : ''}`}>
              <MentionText content={message.content} usernames={memberUsernames} />
            </div>
          )}
        </div>
        {showTime && (
          <span className="text-[10px] text-slate-500 mt-1 ml-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {formatTime(message.createdAt)}
          </span>
        )}
      </div>
      {contextMenu && (
        <FriendContextMenu
          friend={{
            id: 0,
            friendId: message.senderId,
            friendUsername: '',
            friendDisplayName: message.senderName,
            status: 'ACCEPTED',
            createdAt: '',
          }}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onViewProfile={(userId) => { onViewProfile?.(userId); setContextMenu(null); }}
          onUnfriend={(friendId) => { onUnfriend?.(friendId); setContextMenu(null); }}
        />
      )}
    </div>
  );
};
