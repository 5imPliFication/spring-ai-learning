package com.example.ai.memory;

import java.time.Instant;
import java.util.List;

/** Older messages of a room that relate to a query: what the AI "remembers" beyond its recent-context window. */
public interface RoomMemory {

    record Recalled(Long messageId, String senderId, String content, Instant createdAt, double similarity) {
    }

    /**
     * Up to {@code limit} messages of {@code roomId} most similar to {@code query}, oldest first, all with ids below
     * {@code beforeMessageId} (so nothing already in the recent context comes back). Empty when memory is off.
     */
    List<Recalled> recall(String roomId, String query, Long beforeMessageId, int limit);

    /** Memory switched off: recalls nothing. */
    RoomMemory NONE = (roomId, query, beforeMessageId, limit) -> List.of();
}
