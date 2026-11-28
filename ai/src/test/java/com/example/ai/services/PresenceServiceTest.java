package com.example.ai.services;

import com.example.ai.dto.PresenceEvent;
import com.example.ai.entity.RoomMember;
import com.example.ai.repository.FriendRepository;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.UserRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Clock;
import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class PresenceServiceTest {

    SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    RoomMemberRepository members = mock(RoomMemberRepository.class);
    FriendRepository friends = mock(FriendRepository.class);
    UserRepository users = mock(UserRepository.class);
    SimpleMeterRegistry meters = new SimpleMeterRegistry();
    PresenceService presence;

    @BeforeEach
    void setUp() {
        when(members.findByUserId("u1")).thenReturn(List.of(RoomMember.builder().roomId("r1").userId("u1").build()));
        presence = new PresenceService(messaging, members, friends, users, meters, Duration.ofMillis(200), Clock.systemUTC());
    }

    private List<PresenceEvent> roomEvents() {
        var captor = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(messaging, atLeast(0)).convertAndSend(eq("/topic/room/r1"), captor.capture());
        return captor.getAllValues().stream().map(PresenceEvent.class::cast).toList();
    }

    @Test
    void severalTabsCountAsOneUser() throws Exception {
        presence.connected("s1", "u1");
        presence.connected("s2", "u1");
        assertThat(roomEvents()).extracting(PresenceEvent::online).containsExactly(true);
        assertThat(meters.get("presence.online").gauge().value()).isEqualTo(1.0);
        assertThat(meters.get("ws.sessions").gauge().value()).isEqualTo(2.0);

        presence.disconnected("s1");
        Thread.sleep(400);
        assertThat(presence.isOnline("u1")).isTrue();
        assertThat(roomEvents()).hasSize(1);
    }

    @Test
    void reloadWithinTheGraceWindowIsInvisible() throws Exception {
        presence.connected("s1", "u1");
        presence.disconnected("s1");
        presence.connected("s2", "u1"); // the reloaded page
        Thread.sleep(400);
        assertThat(roomEvents()).extracting(PresenceEvent::online).containsExactly(true);
        verify(users, never()).bulkUpdateLastActiveAt(any(), any());
    }

    @Test
    void goesOfflineAfterGraceAndRecordsLastSeen_countingADuplicateDisconnectOnce() throws Exception {
        presence.connected("s1", "u1");
        presence.disconnected("s1");
        presence.disconnected("s1"); // Spring can publish the same disconnect twice
        assertThat(presence.isOnline("u1")).as("still shown online during grace").isTrue();

        Thread.sleep(500);
        assertThat(presence.isOnline("u1")).isFalse();
        List<PresenceEvent> events = roomEvents();
        assertThat(events).extracting(PresenceEvent::online).containsExactly(true, false);
        assertThat(events.get(1).lastSeenAt()).isNotNull();
        verify(users).bulkUpdateLastActiveAt(any(), eq(List.of("u1")));
    }
}
