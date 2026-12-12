package com.example.ai.calls;

import com.example.ai.dto.CallEvent;
import com.example.ai.dto.CallParticipant;
import com.example.ai.dto.CallSignal;
import com.example.ai.dto.IceServer;
import com.example.ai.entity.Room;
import com.example.ai.entity.RoomMember;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.RoomRepository;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Voice calls: one per room, joined over STOMP. The server only keeps track of who is in which call and relays
 * WebRTC setup messages between them; the audio itself goes browser to browser.
 * <p>
 * Membership of the room is checked by {@code JwtWebSocketAuthInterceptor} before any {@code /app/call/...} message
 * reaches this service. In a direct-message room, starting a call rings the other person.
 */
@Slf4j
@Service
@EnableConfigurationProperties(CallProperties.class)
public class CallService {

    private final CallRegistry registry;
    private final CallProperties properties;
    private final SimpMessagingTemplate messaging;
    private final RoomRepository rooms;
    private final RoomMemberRepository roomMembers;
    private final Clock clock;

    @Autowired
    public CallService(CallProperties properties, SimpMessagingTemplate messaging, RoomRepository rooms,
                       RoomMemberRepository roomMembers, MeterRegistry meters) {
        this(properties, messaging, rooms, roomMembers, meters, Clock.systemUTC());
    }

    CallService(CallProperties properties, SimpMessagingTemplate messaging, RoomRepository rooms,
                RoomMemberRepository roomMembers, MeterRegistry meters, Clock clock) {
        this.properties = properties;
        this.messaging = messaging;
        this.rooms = rooms;
        this.roomMembers = roomMembers;
        this.clock = clock;
        this.registry = new CallRegistry(properties.maxParticipants(), clock);
        Gauge.builder("calls.active", registry, CallRegistry::activeCalls)
                .description("Voice calls with at least one person in them").register(meters);
        Gauge.builder("calls.participants", registry, CallRegistry::participantCount)
                .description("People in a voice call").register(meters);
    }

    public void join(String roomId, String userId, String displayName, String sessionId, String clientId) {
        if (clientId == null || clientId.isBlank()) return;
        CallRegistry.JoinResult result = registry.join(roomId, userId, displayName, sessionId, clientId);
        if (result.full()) {
            messaging.convertAndSendToUser(userId, CallEvent.QUEUE, CallEvent.full(roomId));
            return;
        }
        if (result.takenOver()) {
            messaging.convertAndSendToUser(userId, CallEvent.QUEUE, CallEvent.takenOver(roomId, clientId));
        }
        if (result.previousRoom() != null) {
            broadcastState(result.previousRoom());
        }
        broadcastState(roomId);
        ringIfDirect(roomId, userId, displayName);
    }

    public void leave(String roomId, String userId, String clientId) {
        if (registry.leave(roomId, userId, clientId)) {
            broadcastState(roomId);
        }
    }

    public void setMuted(String roomId, String userId, boolean muted) {
        if (registry.setMuted(roomId, userId, muted)) {
            broadcastState(roomId);
        }
    }

    /** The person being rung said no: tell whoever is waiting in the call. */
    public void decline(String roomId, String userId, String displayName) {
        if (registry.isInCall(roomId, userId)) return;
        for (CallRegistry.Participant p : registry.participants(roomId)) {
            messaging.convertAndSendToUser(p.userId(), CallEvent.QUEUE, CallEvent.declined(roomId, userId, displayName));
        }
    }

    /** Passes WebRTC setup from one participant to another; both must be in this call. */
    public void relay(String roomId, String fromUserId, CallSignal signal) {
        if (signal == null || signal.to() == null || signal.kind() == null) return;
        if (!Set.of("offer", "answer", "ice").contains(signal.kind())) return;
        if (fromUserId.equals(signal.to())) return;
        if (!registry.isInCall(roomId, fromUserId) || !registry.isInCall(roomId, signal.to())) return;
        messaging.convertAndSendToUser(signal.to(), CallSignal.QUEUE,
                new CallSignal(roomId, fromUserId, null, signal.kind(), signal.data()));
    }

    /** Calls going on in the rooms this user belongs to, for the first paint before any STATE event arrives. */
    public Map<String, List<CallParticipant>> activeCallsFor(String userId) {
        List<String> roomIds = roomMembers.findByUserId(userId).stream().map(RoomMember::getRoomId).toList();
        Map<String, List<CallParticipant>> result = new java.util.LinkedHashMap<>();
        registry.active(roomIds).forEach((roomId, participants) -> result.put(roomId, toDto(participants)));
        return result;
    }

    /**
     * STUN for everyone, plus a TURN relay with a short-lived credential when one is configured. The credential is
     * coturn's "REST API" scheme: username {@code <expiry epoch seconds>:<userId>}, password
     * {@code base64(HMAC-SHA1(static-auth-secret, username))}, so coturn can check it without asking this server.
     */
    public List<IceServer> iceServers(String userId) {
        List<IceServer> servers = new ArrayList<>();
        if (!properties.stunUrls().isEmpty()) {
            servers.add(new IceServer(properties.stunUrls(), null, null));
        }
        if (properties.turnEnabled()) {
            long expiresAt = clock.instant().plus(properties.turnTtl()).getEpochSecond();
            String username = expiresAt + ":" + userId;
            servers.add(new IceServer(properties.turnUrls(), username, turnPassword(properties.turnSecret(), username)));
        }
        return servers;
    }

    static String turnPassword(String secret, String username) {
        try {
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA1"));
            return Base64.getEncoder().encodeToString(mac.doFinal(username.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("HmacSHA1 unavailable", e);
        }
    }

    @EventListener
    public void onSessionDisconnect(SessionDisconnectEvent event) {
        for (String roomId : registry.removeSession(event.getSessionId())) {
            broadcastState(roomId);
        }
    }

    CallRegistry registry() {
        return registry;
    }

    public boolean isInCall(String roomId, String userId) {
        return registry.isInCall(roomId, userId);
    }

    public boolean hasAzura(String roomId) {
        return registry.hasAzura(roomId);
    }

    /** Adds or removes Azura and tells the room. Only someone in the call may do it. */
    public boolean setAzura(String roomId, String userId, boolean present) {
        if (!registry.isInCall(roomId, userId) || !registry.setAzura(roomId, present)) return false;
        broadcastState(roomId);
        return true;
    }

    /** Sends an event to everyone in the call right now. */
    public void sendToCall(String roomId, CallEvent event) {
        for (CallRegistry.Participant p : registry.participants(roomId)) {
            messaging.convertAndSendToUser(p.userId(), CallEvent.QUEUE, event);
        }
    }

    public void sendToUser(String userId, CallEvent event) {
        messaging.convertAndSendToUser(userId, CallEvent.QUEUE, event);
    }

    private void ringIfDirect(String roomId, String callerId, String callerName) {
        // Ring only when the caller is alone: joining a call the other person is already in is answering it.
        if (registry.participants(roomId).size() != 1) return;
        Room room = rooms.findByIdAndDeletedAtIsNull(roomId).orElse(null);
        if (room == null || !"DIRECT".equalsIgnoreCase(room.getType())) return;
        for (RoomMember m : roomMembers.findByRoomId(roomId)) {
            if (!m.getUserId().equals(callerId)) {
                messaging.convertAndSendToUser(m.getUserId(), CallEvent.QUEUE, CallEvent.ring(roomId, callerId, callerName));
            }
        }
    }

    /** Everyone who can see the room hears about its call, whether or not they're in it. */
    private void broadcastState(String roomId) {
        try {
            CallEvent event = CallEvent.state(roomId, toDto(registry.participants(roomId)), registry.hasAzura(roomId));
            Set<String> recipients = new LinkedHashSet<>();
            roomMembers.findByRoomId(roomId).forEach(m -> recipients.add(m.getUserId()));
            rooms.findByIdAndDeletedAtIsNull(roomId).map(Room::getCreatedBy).ifPresent(recipients::add);
            for (String userId : recipients) {
                messaging.convertAndSendToUser(userId, CallEvent.QUEUE, event);
            }
        } catch (Exception e) {
            log.warn("Call state broadcast for room {} failed: {}", roomId, e.getMessage());
        }
    }

    private static List<CallParticipant> toDto(List<CallRegistry.Participant> participants) {
        return participants.stream().map(p -> new CallParticipant(p.userId(), p.displayName(), p.muted())).toList();
    }
}
