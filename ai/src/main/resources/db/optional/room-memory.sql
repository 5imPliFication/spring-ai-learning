-- Long-term room memory (RAG). Optional: applied at startup by RoomMemoryService, not by Flyway, because it needs
-- the pgvector extension, which not every Postgres has. Without it the app runs normally with memory off,
-- and it switches on by itself on the next start after pgvector becomes available. Every statement is idempotent.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS message_embeddings (
    message_id BIGINT PRIMARY KEY REFERENCES room_messages(id) ON DELETE CASCADE,
    room_id    VARCHAR(36) NOT NULL,
    embedding  vector(384) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Retrieval is always within one room, so filter by room first and rank that room's vectors exactly.
-- (A global HNSW index would rank across all rooms and drop matches when filtered to one; at this scale an exact
-- scan per room is both correct and fast.)
CREATE INDEX IF NOT EXISTS idx_message_embeddings_room ON message_embeddings(room_id);
