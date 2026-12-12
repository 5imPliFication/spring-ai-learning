package com.example.ai.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Voice-call news for one user, sent to {@code /user/queue/calls}.
 * <ul>
 *   <li>{@code STATE}: who is in the call of {@code roomId} now (empty = the call ended), and whether Azura is in it.
 *       Sent to every member of the room, so sidebars can show who's in voice without being in the call.</li>
 *   <li>{@code RING}: someone started a call in a direct-message room ({@code fromUserId}, {@code fromName}).</li>
 *   <li>{@code DECLINED}: the person being called declined.</li>
 *   <li>{@code TAKEN_OVER}: the user joined this call from another tab ({@code clientId}); other tabs leave it.</li>
 *   <li>{@code FULL}: the call is full; the join did nothing.</li>
 * </ul>
 * Azura, to everyone in the call:
 * <ul>
 *   <li>{@code AZURA_LISTENING} / {@code AZURA_LISTENING_END}: {@code from} is asking her something / stopped.</li>
 *   <li>{@code AZURA_ASKED}: the question ({@code text}) was sent; she's thinking.</li>
 *   <li>{@code AZURA_SAY}: the next sentence to speak ({@code text}, numbered by {@code seq}).</li>
 *   <li>{@code AZURA_DONE}: nothing more to say. {@code AZURA_STOP}: someone cut her off; stop speaking now.</li>
 *   <li>{@code AZURA_ERROR}: no answer; {@code text} says why (sent to the asker only).</li>
 * </ul>
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CallEvent(String type, String roomId, List<CallParticipant> participants, Boolean azura,
                        String fromUserId, String fromName, String clientId, String text, Integer seq) {

    public static final String QUEUE = "/queue/calls";

    public static CallEvent state(String roomId, List<CallParticipant> participants, boolean azura) {
        return new CallEvent("STATE", roomId, participants, azura, null, null, null, null, null);
    }

    public static CallEvent ring(String roomId, String fromUserId, String fromName) {
        return from("RING", roomId, fromUserId, fromName);
    }

    public static CallEvent declined(String roomId, String byUserId, String byName) {
        return from("DECLINED", roomId, byUserId, byName);
    }

    public static CallEvent takenOver(String roomId, String clientId) {
        return new CallEvent("TAKEN_OVER", roomId, null, null, null, null, clientId, null, null);
    }

    public static CallEvent full(String roomId) {
        return of("FULL", roomId);
    }

    public static CallEvent azuraListening(String roomId, String userId, String name, boolean listening) {
        return from(listening ? "AZURA_LISTENING" : "AZURA_LISTENING_END", roomId, userId, name);
    }

    public static CallEvent azuraAsked(String roomId, String userId, String name, String question) {
        return new CallEvent("AZURA_ASKED", roomId, null, null, userId, name, null, question, null);
    }

    public static CallEvent azuraSay(String roomId, String sentence, int seq) {
        return new CallEvent("AZURA_SAY", roomId, null, null, null, null, null, sentence, seq);
    }

    public static CallEvent azuraDone(String roomId) {
        return of("AZURA_DONE", roomId);
    }

    public static CallEvent azuraStop(String roomId, String byUserId, String byName) {
        return from("AZURA_STOP", roomId, byUserId, byName);
    }

    public static CallEvent azuraError(String roomId, String message) {
        return new CallEvent("AZURA_ERROR", roomId, null, null, null, null, null, message, null);
    }

    private static CallEvent of(String type, String roomId) {
        return new CallEvent(type, roomId, null, null, null, null, null, null, null);
    }

    private static CallEvent from(String type, String roomId, String userId, String name) {
        return new CallEvent(type, roomId, null, null, userId, name, null, null, null);
    }
}
