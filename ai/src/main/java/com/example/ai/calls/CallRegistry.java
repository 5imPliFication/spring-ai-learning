package com.example.ai.calls;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Who is in which call, in this JVM only (like the simple broker and presence; several instances would need Redis).
 * <p>
 * A call belongs to a room and exists while someone is in it. Rules:
 * <ul>
 *   <li>A user is in at most one call. Joining another call leaves the previous one.</li>
 *   <li>A user is in a call from one tab ({@code clientId}) at a time. Joining from a second tab takes the call over.</li>
 *   <li>A call holds at most {@code maxParticipants} people.</li>
 * </ul>
 * Thread-safe: every method holds this object's lock. Nothing here talks to the network or the database.
 */
public final class CallRegistry {

    public record Participant(String userId, String displayName, String sessionId, String clientId,
                              boolean muted, Instant joinedAt) {
        Participant withMuted(boolean muted) {
            return new Participant(userId, displayName, sessionId, clientId, muted, joinedAt);
        }
    }

    /**
     * What a join did.
     *
     * @param full         the call was full; nothing changed
     * @param previousRoom the call the user was in before and has now left, or null
     * @param takenOver    the user was already in this call from another tab, which has now lost it
     */
    public record JoinResult(boolean full, String previousRoom, boolean takenOver) {
        static final JoinResult FULL = new JoinResult(true, null, false);
    }

    private final int maxParticipants;
    private final Clock clock;
    /** roomId → participants by userId, in join order. */
    private final Map<String, LinkedHashMap<String, Participant>> calls = new HashMap<>();
    private final Map<String, String> roomByUser = new HashMap<>();
    /** Calls Azura has been added to. She leaves when the call ends. */
    private final java.util.Set<String> azuraRooms = new java.util.HashSet<>();

    public CallRegistry(int maxParticipants, Clock clock) {
        this.maxParticipants = maxParticipants;
        this.clock = clock;
    }

    public synchronized JoinResult join(String roomId, String userId, String displayName, String sessionId, String clientId) {
        String currentRoom = roomByUser.get(userId);
        LinkedHashMap<String, Participant> call = calls.get(roomId);
        boolean alreadyHere = roomId.equals(currentRoom);
        if (!alreadyHere && call != null && call.size() >= maxParticipants) {
            return JoinResult.FULL;
        }

        String previousRoom = null;
        if (currentRoom != null && !alreadyHere) {
            remove(currentRoom, userId);
            previousRoom = currentRoom;
        }

        call = calls.computeIfAbsent(roomId, k -> new LinkedHashMap<>());
        Participant existing = call.get(userId);
        boolean takenOver = existing != null && !existing.clientId().equals(clientId);
        // Rejoining from the same tab (e.g. after a reconnect) keeps the mute state and join time.
        Participant joined = existing != null && !takenOver
                ? new Participant(userId, displayName, sessionId, clientId, existing.muted(), existing.joinedAt())
                : new Participant(userId, displayName, sessionId, clientId, false, clock.instant());
        call.put(userId, joined);
        roomByUser.put(userId, roomId);
        return new JoinResult(false, previousRoom, takenOver);
    }

    /** Leaves only if this tab is the one in the call, so a late leave from a taken-over tab changes nothing. */
    public synchronized boolean leave(String roomId, String userId, String clientId) {
        Participant p = participant(roomId, userId);
        if (p == null || !p.clientId().equals(clientId)) return false;
        remove(roomId, userId);
        return true;
    }

    public synchronized boolean setMuted(String roomId, String userId, boolean muted) {
        LinkedHashMap<String, Participant> call = calls.get(roomId);
        Participant p = call == null ? null : call.get(userId);
        if (p == null || p.muted() == muted) return false;
        call.put(userId, p.withMuted(muted));
        return true;
    }

    /** The STOMP session closed: drop whoever was in a call through it. Returns the rooms that changed. */
    public synchronized List<String> removeSession(String sessionId) {
        List<String> changed = new ArrayList<>();
        for (var entry : List.copyOf(calls.entrySet())) {
            for (Participant p : List.copyOf(entry.getValue().values())) {
                if (p.sessionId().equals(sessionId)) {
                    remove(entry.getKey(), p.userId());
                    changed.add(entry.getKey());
                }
            }
        }
        return changed;
    }

    public synchronized boolean isInCall(String roomId, String userId) {
        return participant(roomId, userId) != null;
    }

    public synchronized List<Participant> participants(String roomId) {
        LinkedHashMap<String, Participant> call = calls.get(roomId);
        return call == null ? List.of() : List.copyOf(call.values());
    }

    public synchronized Optional<String> roomOf(String userId) {
        return Optional.ofNullable(roomByUser.get(userId));
    }

    /** Active calls among these rooms. */
    public synchronized Map<String, List<Participant>> active(Collection<String> roomIds) {
        Map<String, List<Participant>> result = new LinkedHashMap<>();
        for (String roomId : roomIds) {
            LinkedHashMap<String, Participant> call = calls.get(roomId);
            if (call != null) result.put(roomId, List.copyOf(call.values()));
        }
        return result;
    }

    /** Adds or removes Azura; only for a call that exists. Returns whether anything changed. */
    public synchronized boolean setAzura(String roomId, boolean present) {
        if (!calls.containsKey(roomId)) return false;
        return present ? azuraRooms.add(roomId) : azuraRooms.remove(roomId);
    }

    public synchronized boolean hasAzura(String roomId) {
        return azuraRooms.contains(roomId);
    }

    public synchronized int activeCalls() {
        return calls.size();
    }

    public synchronized int participantCount() {
        return roomByUser.size();
    }

    private Participant participant(String roomId, String userId) {
        LinkedHashMap<String, Participant> call = calls.get(roomId);
        return call == null ? null : call.get(userId);
    }

    private void remove(String roomId, String userId) {
        LinkedHashMap<String, Participant> call = calls.get(roomId);
        if (call == null) return;
        call.remove(userId);
        if (call.isEmpty()) {
            calls.remove(roomId);
            azuraRooms.remove(roomId);
        }
        roomByUser.remove(userId, roomId);
    }
}
