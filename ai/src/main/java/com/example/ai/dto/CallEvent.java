package com.example.ai.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Voice-call news for one user, sent to {@code /user/queue/calls}.
 * <ul>
 *   <li>{@code STATE}: who is in the call of {@code roomId} now (empty = the call ended). Sent to every member of the
 *       room, so sidebars can show who's in voice without being in the call.</li>
 *   <li>{@code RING}: someone started a call in a direct-message room ({@code fromUserId}, {@code fromName}).</li>
 *   <li>{@code DECLINED}: the person being called declined.</li>
 *   <li>{@code TAKEN_OVER}: the user joined this call from another tab ({@code clientId}); other tabs leave it.</li>
 *   <li>{@code FULL}: the call is full; the join did nothing.</li>
 * </ul>
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CallEvent(String type, String roomId, List<CallParticipant> participants,
                        String fromUserId, String fromName, String clientId) {

    public static final String QUEUE = "/queue/calls";

    public static CallEvent state(String roomId, List<CallParticipant> participants) {
        return new CallEvent("STATE", roomId, participants, null, null, null);
    }

    public static CallEvent ring(String roomId, String fromUserId, String fromName) {
        return new CallEvent("RING", roomId, null, fromUserId, fromName, null);
    }

    public static CallEvent declined(String roomId, String byUserId, String byName) {
        return new CallEvent("DECLINED", roomId, null, byUserId, byName, null);
    }

    public static CallEvent takenOver(String roomId, String clientId) {
        return new CallEvent("TAKEN_OVER", roomId, null, null, null, clientId);
    }

    public static CallEvent full(String roomId) {
        return new CallEvent("FULL", roomId, null, null, null, null);
    }
}
