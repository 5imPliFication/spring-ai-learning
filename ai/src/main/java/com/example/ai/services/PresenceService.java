package com.example.ai.services;

import com.example.ai.dto.PresenceEvent;
import com.example.ai.entity.Friend;
import com.example.ai.entity.RoomMember;
import com.example.ai.repository.FriendRepository;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.UserRepository;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.stereotype.Service;
import org.springframework.web.socket.messaging.SessionConnectedEvent;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.security.Principal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Who is online, from their STOMP sessions.
 * <p>
 * A user is online while they have at least one connected session (several tabs count once). Going offline waits
 * a short grace period, so a page reload or a brief network drop doesn't flash "offline" to everyone.
 * Changes are pushed as {@link PresenceEvent}s to the rooms the user belongs to and to their friends.
 * <p>
 * State is in this JVM only, like the simple broker itself; with several instances it would move to Redis.
 */
@Slf4j
@Service
public class PresenceService {

    private final SimpMessagingTemplate messaging;
    private final RoomMemberRepository roomMembers;
    private final FriendRepository friends;
    private final UserRepository users;
    private final Duration offlineGrace;
    private final Clock clock;
    private final ScheduledExecutorService scheduler;

    // Guarded by "this". Broadcasting happens outside the lock: it queries the database.
    private final Map<String, String> userBySession = new HashMap<>();
    private final Map<String, Integer> sessionCounts = new HashMap<>();
    private final Map<String, ScheduledFuture<?>> pendingOffline = new HashMap<>();

    @Autowired
    public PresenceService(SimpMessagingTemplate messaging, RoomMemberRepository roomMembers, FriendRepository friends,
                           UserRepository users, MeterRegistry meters,
                           @Value("${app.presence.offline-grace:15s}") Duration offlineGrace) {
        this(messaging, roomMembers, friends, users, meters, offlineGrace, Clock.systemUTC());
    }

    PresenceService(SimpMessagingTemplate messaging, RoomMemberRepository roomMembers, FriendRepository friends,
                    UserRepository users, MeterRegistry meters, Duration offlineGrace, Clock clock) {
        this.messaging = messaging;
        this.roomMembers = roomMembers;
        this.friends = friends;
        this.users = users;
        this.offlineGrace = offlineGrace;
        this.clock = clock;
        this.scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "presence-offline");
            t.setDaemon(true);
            return t;
        });
        Gauge.builder("presence.online", this, PresenceService::onlineUserCount)
                .description("Users with at least one connected WebSocket session").register(meters);
        Gauge.builder("ws.sessions", this, PresenceService::sessionCount)
                .description("Connected STOMP sessions").register(meters);
    }

    @EventListener
    public void onConnected(SessionConnectedEvent event) {
        Principal user = event.getUser();
        String sessionId = StompHeaderAccessor.wrap(event.getMessage()).getSessionId();
        if (user != null) connected(sessionId, user.getName());
    }

    @EventListener
    public void onDisconnected(SessionDisconnectEvent event) {
        disconnected(event.getSessionId());
    }

    public void connected(String sessionId, String userId) {
        if (sessionId == null || userId == null) return;
        boolean cameOnline;
        synchronized (this) {
            if (userBySession.putIfAbsent(sessionId, userId) != null) return;
            int count = sessionCounts.merge(userId, 1, Integer::sum);
            ScheduledFuture<?> pending = pendingOffline.remove(userId);
            if (pending != null) pending.cancel(false);
            // Reconnecting within the grace period: others never saw them leave, so there's nothing to announce.
            cameOnline = count == 1 && pending == null;
        }
        if (cameOnline) broadcast(PresenceEvent.online(userId));
    }

    public void disconnected(String sessionId) {
        if (sessionId == null) return;
        synchronized (this) {
            // Spring may publish the disconnect of one session more than once; only the first counts.
            String userId = userBySession.remove(sessionId);
            if (userId == null) return;
            Integer left = sessionCounts.computeIfPresent(userId, (k, n) -> n > 1 ? n - 1 : null);
            if (left == null) {
                pendingOffline.put(userId, scheduler.schedule(() -> wentOffline(userId),
                        offlineGrace.toMillis(), TimeUnit.MILLISECONDS));
            }
        }
    }

    private void wentOffline(String userId) {
        synchronized (this) {
            if (sessionCounts.containsKey(userId) || pendingOffline.remove(userId) == null) return;
        }
        Instant now = clock.instant();
        try {
            users.bulkUpdateLastActiveAt(now, List.of(userId));
        } catch (Exception e) {
            log.warn("Could not record last-seen time for {}: {}", userId, e.getMessage());
        }
        broadcast(PresenceEvent.offline(userId, now));
    }

    /** Online now, or disconnected so recently that others haven't been told otherwise. */
    public synchronized boolean isOnline(String userId) {
        return sessionCounts.containsKey(userId) || pendingOffline.containsKey(userId);
    }

    public synchronized int onlineUserCount() {
        Set<String> online = new LinkedHashSet<>(sessionCounts.keySet());
        online.addAll(pendingOffline.keySet());
        return online.size();
    }

    public synchronized int sessionCount() {
        return userBySession.size();
    }

    private void broadcast(PresenceEvent event) {
        try {
            for (RoomMember m : roomMembers.findByUserId(event.userId())) {
                messaging.convertAndSend("/topic/room/" + m.getRoomId(), event);
            }
            Set<String> friendIds = new LinkedHashSet<>();
            friends.findByUserIdAndStatus(event.userId(), "ACCEPTED").forEach(f -> friendIds.add(f.getFriendId()));
            friends.findByFriendIdAndStatus(event.userId(), "ACCEPTED").stream()
                    .map(Friend::getUserId).forEach(friendIds::add);
            friendIds.remove(event.userId());
            for (String friendId : friendIds) {
                messaging.convertAndSendToUser(friendId, PresenceEvent.QUEUE, event);
            }
        } catch (Exception e) {
            log.warn("Presence broadcast for {} failed: {}", event.userId(), e.getMessage());
        }
    }

    @PreDestroy
    void shutdown() {
        scheduler.shutdownNow();
    }
}
