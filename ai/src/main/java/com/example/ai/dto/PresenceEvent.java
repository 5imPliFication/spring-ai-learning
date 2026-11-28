package com.example.ai.dto;

import java.time.Instant;

/**
 * A user came online or went offline. Sent on the topics of the rooms they belong to and to their friends'
 * {@code /user/queue/presence}. {@code lastSeenAt} is set when going offline.
 */
public record PresenceEvent(String type, String userId, boolean online, Instant lastSeenAt) {
    public static final String TYPE = "PRESENCE";
    public static final String QUEUE = "/queue/presence";

    public static PresenceEvent online(String userId) {
        return new PresenceEvent(TYPE, userId, true, null);
    }

    public static PresenceEvent offline(String userId, Instant lastSeenAt) {
        return new PresenceEvent(TYPE, userId, false, lastSeenAt);
    }
}
