package com.example.ai.dto;

import java.time.Instant;

/**
 * A member's read position in a room. Broadcast on the room topic as type READ when it moves forward,
 * and returned as a snapshot by GET /rooms/{id}/read-state (type omitted there).
 */
public record ReadReceipt(String type, String userId, Long lastReadMessageId, Instant lastReadAt) {
    public static final String TYPE = "READ";

    public static ReadReceipt event(String userId, Long messageId, Instant at) {
        return new ReadReceipt(TYPE, userId, messageId, at);
    }
}
