-- Per-member read cursor for read receipts: the newest message this member has seen in the room.
-- Only ever moves forward (enforced by the UPDATE in RoomMemberRepository.advanceReadCursor).
ALTER TABLE room_members ADD COLUMN last_read_message_id BIGINT;
ALTER TABLE room_members ADD COLUMN last_read_at TIMESTAMP WITH TIME ZONE;
