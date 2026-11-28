-- Cursor pagination of room history: WHERE room_id = ? [AND id < ?] ORDER BY id DESC LIMIT n
CREATE INDEX IF NOT EXISTS idx_room_messages_room_id_desc ON room_messages(room_id, id DESC);
