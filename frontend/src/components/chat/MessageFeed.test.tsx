// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ChatMessagePayload, Message } from '../../types';
import { MessageFeed } from './MessageFeed';
import { reduceMessages } from './chatEvents';

const ai = (over: Partial<ChatMessagePayload>): ChatMessagePayload => ({
  senderId: 'ai-bot', senderName: 'Azura', content: '', type: 'CHAT', ...over,
});
const question: Message = {
  id: 1, senderId: 'me', senderName: 'Me', content: '@ai when?', messageType: 'TEXT', createdAt: '2026-11-24T10:00:00Z',
};

let scrollSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollSpy = vi.fn();
  Element.prototype.scrollIntoView = scrollSpy as unknown as Element['scrollIntoView'];
});
afterEach(cleanup);

function feed(messages: Message[]) {
  return <MessageFeed messages={messages} currentUserId="me" isAiTyping={false} onReply={() => {}} onDelete={() => {}} />;
}

describe('MessageFeed while an AI reply streams', () => {
  it('shows a growing bubble with a cursor and no actions, then the saved message with actions', () => {
    let msgs = reduceMessages([question], ai({ type: 'STREAM_START', streamId: 's1' }));
    const { container, rerender } = render(feed(msgs));
    expect(container.querySelector('.stream-cursor')).not.toBeNull();

    msgs = reduceMessages(msgs, ai({ type: 'STREAM_DELTA', streamId: 's1', content: 'Friday ' }));
    msgs = reduceMessages(msgs, ai({ type: 'STREAM_DELTA', streamId: 's1', content: 'at 5pm' }));
    rerender(feed(msgs));
    expect(screen.getByText('Friday at 5pm')).toBeTruthy();
    expect(container.querySelector('.stream-cursor')).not.toBeNull();
    // Only the user's own question has a Reply action; the streaming bubble has none yet.
    expect(screen.getAllByText('Reply')).toHaveLength(1);

    msgs = reduceMessages(msgs, ai({ type: 'CHAT', streamId: 's1', messageId: 42, content: 'Friday at 5pm works!' }));
    rerender(feed(msgs));
    expect(screen.getByText('Friday at 5pm works!')).toBeTruthy();
    expect(screen.queryByText('Friday at 5pm')).toBeNull();
    expect(container.querySelector('.stream-cursor')).toBeNull();
    expect(screen.getAllByText('Reply')).toHaveLength(2);
  });

  it('removes the bubble on STREAM_ERROR', () => {
    let msgs = reduceMessages([question], ai({ type: 'STREAM_START', streamId: 's1' }));
    msgs = reduceMessages(msgs, ai({ type: 'STREAM_DELTA', streamId: 's1', content: 'half an ans' }));
    const { container, rerender } = render(feed(msgs));
    expect(screen.getByText('half an ans')).toBeTruthy();

    rerender(feed(reduceMessages(msgs, ai({ type: 'STREAM_ERROR', streamId: 's1' }))));
    expect(screen.queryByText('half an ans')).toBeNull();
    expect(container.querySelector('.stream-cursor')).toBeNull();
  });

  it('follows the stream when at the bottom, jumping instead of smooth-scrolling', () => {
    let msgs = reduceMessages([question], ai({ type: 'STREAM_START', streamId: 's1' }));
    const { rerender } = render(feed(msgs));
    scrollSpy.mockClear();

    msgs = reduceMessages(msgs, ai({ type: 'STREAM_DELTA', streamId: 's1', content: 'more' }));
    rerender(feed(msgs));
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'auto' });
  });

  it('does not yank the reader down while they are scrolled up', () => {
    let msgs = reduceMessages([question], ai({ type: 'STREAM_START', streamId: 's1' }));
    const { container, rerender } = render(feed(msgs));
    const scroller = container.firstElementChild as HTMLElement;
    Object.defineProperty(scroller, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    scroller.scrollTop = 100; // far from the bottom
    fireEvent.scroll(scroller);
    scrollSpy.mockClear();

    msgs = reduceMessages(msgs, ai({ type: 'STREAM_DELTA', streamId: 's1', content: 'more' }));
    rerender(feed(msgs));
    expect(scrollSpy).not.toHaveBeenCalled();
  });
});

describe('MessageFeed history paging', () => {
  const msg = (id: number): Message => ({
    id, senderId: 'other', senderName: 'Other', content: `message ${id}`, messageType: 'TEXT',
    createdAt: new Date(Date.UTC(2026, 10, 24, 10, id)).toISOString(),
  });
  const pagedFeed = (messages: Message[], onLoadOlder: () => void, hasMoreHistory = true) => (
    <MessageFeed messages={messages} currentUserId="me" isAiTyping={false}
      hasMoreHistory={hasMoreHistory} onLoadOlder={onLoadOlder} />
  );

  it('asks for older messages when scrolled near the top, and not when there are none', () => {
    const onLoadOlder = vi.fn();
    const { rerender } = render(pagedFeed([msg(5), msg(6)], onLoadOlder));
    const scroller = screen.getByTestId('message-feed');
    Object.defineProperty(scroller, 'scrollHeight', { value: 3000, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    onLoadOlder.mockClear();

    scroller.scrollTop = 1500;
    fireEvent.scroll(scroller);
    expect(onLoadOlder).not.toHaveBeenCalled();

    scroller.scrollTop = 50;
    fireEvent.scroll(scroller);
    expect(onLoadOlder).toHaveBeenCalledTimes(1);

    rerender(pagedFeed([msg(5), msg(6)], onLoadOlder, false));
    onLoadOlder.mockClear();
    fireEvent.scroll(scroller);
    expect(onLoadOlder).not.toHaveBeenCalled();
    expect(screen.getByText('Beginning of conversation')).toBeTruthy();
  });

  it('keeps the reader in place when older messages are prepended, without autoscrolling', () => {
    const onLoadOlder = vi.fn();
    let height = 1000;
    const { rerender } = render(pagedFeed([msg(5), msg(6)], onLoadOlder));
    const scroller = screen.getByTestId('message-feed');
    Object.defineProperty(scroller, 'scrollHeight', { get: () => height, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    scroller.scrollTop = 120;
    fireEvent.scroll(scroller);
    scrollSpy.mockClear();

    height = 1600; // the older page adds 600px above
    rerender(pagedFeed([msg(3), msg(4), msg(5), msg(6)], onLoadOlder));
    expect(scroller.scrollTop).toBe(720);
    expect(scrollSpy).not.toHaveBeenCalled();
  });
});

describe('MessageFeed read receipts', () => {
  const m = (id: number, senderId: string): Message => ({
    id, senderId, senderName: senderId, content: `text ${id}`, messageType: 'TEXT',
    createdAt: new Date(Date.UTC(2026, 10, 24, 10, id)).toISOString(),
  });
  const members = [
    { userId: 'me', username: 'me', displayName: 'Me', role: 'OWNER' as const, joinedAt: '' },
    { userId: 'bob', username: 'bob', displayName: 'Bob', role: 'MEMBER' as const, joinedAt: '' },
  ];

  it('shows who has seen a message, and "Seen" under my message in a DM', () => {
    render(<MessageFeed messages={[m(1, 'bob'), m(2, 'me')]} currentUserId="me" isAiTyping={false}
      members={members} readState={{ bob: 2 }} isDirect />);
    expect(screen.getByLabelText('Seen by Bob')).toBeTruthy();
    expect(screen.getByText('Seen')).toBeTruthy();
  });

  it('reports the newest message as read while at the bottom of a focused tab', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const onReadUpTo = vi.fn();
    render(<MessageFeed messages={[m(1, 'bob'), m(7, 'bob')]} currentUserId="me" isAiTyping={false}
      members={members} readState={{}} onReadUpTo={onReadUpTo} />);
    expect(onReadUpTo).toHaveBeenCalledWith(7);
  });

  it('does not report while the tab is in the background', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const onReadUpTo = vi.fn();
    render(<MessageFeed messages={[m(1, 'bob')]} currentUserId="me" isAiTyping={false}
      members={members} readState={{}} onReadUpTo={onReadUpTo} />);
    expect(onReadUpTo).not.toHaveBeenCalled();
  });
});
