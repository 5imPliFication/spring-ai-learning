package com.example.ai.calls;

import com.example.ai.dto.CallEvent;
import com.example.ai.dto.CallSignal;
import com.example.ai.dto.IceServer;
import com.example.ai.entity.Room;
import com.example.ai.entity.RoomMember;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.RoomRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class CallServiceTest {

    SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    RoomRepository rooms = mock(RoomRepository.class);
    RoomMemberRepository members = mock(RoomMemberRepository.class);
    SimpleMeterRegistry meters = new SimpleMeterRegistry();
    Clock clock = Clock.fixed(Instant.parse("2026-12-12T10:00:00Z"), ZoneOffset.UTC);
    CallService calls;

    @BeforeEach
    void setUp() {
        calls = service(new CallProperties(2, null, null, null, null));
        room("group", "GROUP", "a", "b", "c");
        room("dm", "DIRECT", "a", "b");
    }

    private CallService service(CallProperties props) {
        return new CallService(props, messaging, rooms, members, meters, clock);
    }

    private void room(String id, String type, String... userIds) {
        when(rooms.findByIdAndDeletedAtIsNull(id))
                .thenReturn(Optional.of(Room.builder().id(id).type(type).createdBy(userIds[0]).build()));
        when(members.findByRoomId(id)).thenReturn(java.util.Arrays.stream(userIds)
                .map(u -> RoomMember.builder().roomId(id).userId(u).build()).toList());
    }

    private List<CallEvent> eventsFor(String userId) {
        ArgumentCaptor<Object> captor = ArgumentCaptor.forClass(Object.class);
        verify(messaging, atLeast(0)).convertAndSendToUser(eq(userId), eq(CallEvent.QUEUE), captor.capture());
        return captor.getAllValues().stream().map(CallEvent.class::cast).toList();
    }

    @Test
    void everyMemberSeesWhoIsInTheCall() {
        calls.join("group", "a", "A", "s1", "tab");
        for (String user : List.of("a", "b", "c")) {
            assertThat(eventsFor(user)).singleElement().satisfies(e -> {
                assertThat(e.type()).isEqualTo("STATE");
                assertThat(e.participants()).extracting("userId").containsExactly("a");
            });
        }
        assertThat(meters.get("calls.participants").gauge().value()).isEqualTo(1.0);
    }

    @Test
    void startingADirectCallRingsTheOtherPersonOnce() {
        calls.join("dm", "a", "A", "s1", "tab");
        assertThat(eventsFor("b")).extracting(CallEvent::type).containsExactly("STATE", "RING");

        calls.join("dm", "b", "B", "s2", "tab"); // answering doesn't ring the caller
        assertThat(eventsFor("a")).extracting(CallEvent::type).containsExactly("STATE", "STATE");
    }

    @Test
    void groupCallsDontRing() {
        calls.join("group", "a", "A", "s1", "tab");
        assertThat(eventsFor("b")).extracting(CallEvent::type).containsOnly("STATE");
    }

    @Test
    void declineTellsTheCaller() {
        calls.join("dm", "a", "A", "s1", "tab");
        calls.decline("dm", "b", "B");
        assertThat(eventsFor("a")).extracting(CallEvent::type).endsWith("DECLINED");
    }

    @Test
    void fullCallTellsOnlyTheNewcomer() {
        calls.join("group", "a", "A", "s1", "t");
        calls.join("group", "b", "B", "s2", "t");
        clearInvocations(messaging);
        calls.join("group", "c", "C", "s3", "t");
        assertThat(eventsFor("c")).extracting(CallEvent::type).containsExactly("FULL");
        assertThat(eventsFor("a")).isEmpty();
    }

    @Test
    void signalsOnlyFlowBetweenPeopleInTheSameCall() {
        calls.join("group", "a", "A", "s1", "t");
        calls.join("group", "b", "B", "s2", "t");
        Map<String, Object> sdp = Map.of("type", "offer", "sdp", "v=0");

        calls.relay("group", "a", new CallSignal(null, null, "b", "offer", sdp));
        verify(messaging).convertAndSendToUser("b", CallSignal.QUEUE, new CallSignal("group", "a", null, "offer", sdp));

        clearInvocations(messaging);
        calls.relay("group", "c", new CallSignal(null, null, "b", "offer", sdp));   // c isn't in the call
        calls.relay("group", "a", new CallSignal(null, null, "c", "offer", sdp));   // nor is the target
        calls.relay("group", "a", new CallSignal(null, null, "b", "bogus", sdp));   // unknown kind
        calls.relay("dm", "a", new CallSignal(null, null, "b", "offer", sdp));      // wrong call
        verify(messaging, never()).convertAndSendToUser(any(), eq(CallSignal.QUEUE), any());
    }

    @Test
    void closedSessionUpdatesTheRoom() {
        calls.join("group", "a", "A", "s1", "t");
        clearInvocations(messaging);
        calls.onSessionDisconnect(new org.springframework.web.socket.messaging.SessionDisconnectEvent(
                this, mock(org.springframework.messaging.Message.class), "s1",
                org.springframework.web.socket.CloseStatus.NORMAL));
        assertThat(eventsFor("b")).singleElement().satisfies(e -> assertThat(e.participants()).isEmpty());
    }

    @Test
    void stunOnlyWithoutTurnConfig() {
        assertThat(calls.iceServers("a")).singleElement()
                .satisfies(s -> assertThat(s.credential()).isNull());
    }

    @Test
    void turnCredentialFollowsCoturnRestScheme() {
        CallService withTurn = service(new CallProperties(6, List.of("stun:x"), List.of("turn:turn.example:3478"),
                "s3cret", Duration.ofHours(1)));
        IceServer turn = withTurn.iceServers("user-1").get(1);
        long expiry = Instant.parse("2026-12-12T11:00:00Z").getEpochSecond();
        assertThat(turn.username()).isEqualTo(expiry + ":user-1");
        assertThat(turn.credential()).isEqualTo(CallService.turnPassword("s3cret", expiry + ":user-1"));
        assertThat(turn.urls()).containsExactly("turn:turn.example:3478");
    }

    @Test
    void turnPasswordMatchesOpenssl() {
        // echo -n "1700000000:alice" | openssl dgst -sha1 -hmac secret -binary | base64
        assertThat(CallService.turnPassword("secret", "1700000000:alice")).isEqualTo("d8soP47RbdIKLDUOpnJPVQyq5Ts=");
    }
}
