package com.example.ai.calls;

import com.example.ai.dto.CallEvent;
import com.example.ai.entity.Room;
import com.example.ai.entity.RoomMember;
import com.example.ai.entity.RoomMessage;
import com.example.ai.memory.RoomMemoryService;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.repository.RoomRepository;
import com.example.ai.services.AzuraReplyService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Clock;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class AzuraCallServiceTest {

    SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    RoomRepository rooms = mock(RoomRepository.class);
    RoomMemberRepository members = mock(RoomMemberRepository.class);
    RoomMessageRepository messages = mock(RoomMessageRepository.class);
    RoomMemoryService memory = mock(RoomMemoryService.class);
    AzuraReplyService replies = mock(AzuraReplyService.class);
    SimpleMeterRegistry meters = new SimpleMeterRegistry();
    CallService calls;
    AzuraCallService azura;
    /** The sink of the last voice request, to play the model's side. */
    AtomicReference<AzuraReplyService.VoiceSink> sink = new AtomicReference<>();

    @BeforeEach
    void setUp() {
        when(rooms.findByIdAndDeletedAtIsNull("r")).thenReturn(Optional.of(Room.builder().id("r").name("standup").type("GROUP").build()));
        when(members.findByRoomId("r")).thenReturn(List.of(
                RoomMember.builder().roomId("r").userId("a").build(),
                RoomMember.builder().roomId("r").userId("b").build(),
                RoomMember.builder().roomId("r").userId("c").build()));
        when(messages.save(any())).thenAnswer(i -> {
            RoomMessage m = i.getArgument(0);
            m.setId(42L);
            return m;
        });
        doAnswer(i -> {
            sink.set(i.getArgument(3));
            return null;
        }).when(replies).requestVoiceReply(eq("r"), any(), any(), any());

        calls = new CallService(new CallProperties(6, null, null, null, null), messaging, rooms, members, meters, Clock.systemUTC());
        azura = new AzuraCallService(calls, replies, messages, rooms, memory, messaging, meters);
        calls.join("r", "a", "Ann", "s1", "t");
        calls.join("r", "b", "Ben", "s2", "t");
        clearInvocations(messaging);
    }

    private List<CallEvent> eventsFor(String userId) {
        ArgumentCaptor<Object> captor = ArgumentCaptor.forClass(Object.class);
        verify(messaging, atLeast(0)).convertAndSendToUser(eq(userId), eq(CallEvent.QUEUE), captor.capture());
        return captor.getAllValues().stream().map(CallEvent.class::cast).toList();
    }

    private List<String> types(String userId) {
        return eventsFor(userId).stream().map(CallEvent::type).toList();
    }

    @Test
    void askingNeedsAzuraInTheCall() {
        azura.ask("r", "a", "Ann", "hello?");
        verifyNoInteractions(replies);

        azura.add("r", "a");
        assertThat(eventsFor("c")).last().satisfies(e -> assertThat(e.azura()).isTrue()); // the room sees she joined
        azura.ask("r", "a", "Ann", "hello?");
        verify(replies).requestVoiceReply(eq("r"), eq("a"), eq("standup"), any());
    }

    @Test
    void outsidersCantAddOrAskHer() {
        azura.add("r", "c");
        assertThat(calls.hasAzura("r")).isFalse();
        azura.add("r", "a");
        azura.ask("r", "c", "Cat", "hi");
        verifyNoInteractions(replies);
    }

    @Test
    void questionIsPostedToChatAndTheAnswerIsSentToEveryoneInTheCall() {
        azura.add("r", "a");
        azura.ask("r", "a", "Ann", "  what's on tomorrow?  ");

        ArgumentCaptor<RoomMessage> saved = ArgumentCaptor.forClass(RoomMessage.class);
        verify(messages).save(saved.capture());
        assertThat(saved.getValue().getSenderId()).isEqualTo("a");
        assertThat(saved.getValue().getContent()).isEqualTo("🎙 what's on tomorrow?");
        verify(memory).onMessageSaved(saved.getValue());

        sink.get().sentence("Two meetings.");
        sink.get().sentence("Both before noon.");
        sink.get().done();
        for (String user : List.of("a", "b")) {
            List<CallEvent> events = eventsFor(user).stream().filter(e -> e.type().startsWith("AZURA")).toList();
            assertThat(events).extracting(CallEvent::type).containsExactly("AZURA_ASKED", "AZURA_SAY", "AZURA_SAY", "AZURA_DONE");
            assertThat(events.get(0).text()).isEqualTo("what's on tomorrow?");
            assertThat(events).extracting(CallEvent::seq).containsExactly(null, 0, 1, null);
        }
        assertThat(types("c")).doesNotContain("AZURA_SAY"); // not in the call
    }

    @Test
    void oneQuestionAtATime() {
        azura.add("r", "a");
        azura.ask("r", "a", "Ann", "first");
        azura.ask("r", "b", "Ben", "second");
        verify(replies, times(1)).requestVoiceReply(any(), any(), any(), any());
        assertThat(eventsFor("b")).filteredOn(e -> "AZURA_ERROR".equals(e.type())).singleElement()
                .satisfies(e -> assertThat(e.text()).contains("still answering"));

        sink.get().done();
        azura.ask("r", "b", "Ben", "second");
        verify(replies, times(2)).requestVoiceReply(any(), any(), any(), any());
    }

    @Test
    void stopCutsHerOffForEveryone() {
        azura.add("r", "a");
        azura.ask("r", "a", "Ann", "tell me a long story");
        sink.get().sentence("Once upon a time.");
        azura.stop("r", "b", "Ben");
        sink.get().sentence("There was a dragon.");
        sink.get().done();

        List<String> heard = eventsFor("a").stream().filter(e -> "AZURA_SAY".equals(e.type())).map(CallEvent::text).toList();
        assertThat(heard).containsExactly("Once upon a time.");
        assertThat(types("a")).contains("AZURA_STOP").doesNotContain("AZURA_DONE");
    }

    @Test
    void failureTellsTheAskerWhyAndFreesHerUp() {
        azura.add("r", "a");
        azura.ask("r", "a", "Ann", "hi");
        sink.get().failed("Too often.");
        assertThat(eventsFor("a")).filteredOn(e -> "AZURA_ERROR".equals(e.type())).singleElement()
                .satisfies(e -> assertThat(e.text()).isEqualTo("Too often."));
        assertThat(eventsFor("b")).noneMatch(e -> "AZURA_ERROR".equals(e.type()));
        azura.ask("r", "a", "Ann", "again");
        verify(replies, times(2)).requestVoiceReply(any(), any(), any(), any());
    }

    @Test
    void blankTranscriptJustEndsListening() {
        azura.add("r", "a");
        azura.ask("r", "a", "Ann", "   ");
        verifyNoInteractions(replies);
        assertThat(types("b")).contains("AZURA_LISTENING_END");
    }

    @Test
    void sheLeavesWhenTheCallEnds() {
        azura.add("r", "a");
        calls.leave("r", "a", "t");
        calls.leave("r", "b", "t");
        calls.join("r", "a", "Ann", "s1", "t");
        assertThat(calls.hasAzura("r")).isFalse();
    }
}
