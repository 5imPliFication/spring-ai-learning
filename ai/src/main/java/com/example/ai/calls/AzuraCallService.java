package com.example.ai.calls;

import com.example.ai.dto.CallEvent;
import com.example.ai.dto.ChatMessage;
import com.example.ai.entity.Room;
import com.example.ai.entity.RoomMessage;
import com.example.ai.memory.RoomMemoryService;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.repository.RoomRepository;
import com.example.ai.services.AzuraReplyService;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Azura as an optional participant in a voice call, like a smart speaker in the room.
 * <p>
 * Someone in the call presses "Ask Azura" and talks; their browser transcribes it and sends the text here. The
 * question is posted to the room chat as their message, Azura answers through the normal chat pipeline (context,
 * memory, tools and MCP included), and her reply is sent to everyone in the call one sentence at a time, for their
 * browsers to speak. The reply is saved in the chat too.
 * <p>
 * One question at a time per call. Anyone in the call can stop her mid-answer.
 */
@Service
public class AzuraCallService {

    static final int MAX_QUESTION_CHARS = 1000;
    static final String VOICE_PREFIX = "🎙 ";

    private final CallService calls;
    private final AzuraReplyService azura;
    private final RoomMessageRepository messages;
    private final RoomRepository rooms;
    private final RoomMemoryService memory;
    private final SimpMessagingTemplate messaging;
    private final MeterRegistry meters;

    /** roomId → the answer being spoken now. */
    private final Map<String, Turn> turns = new ConcurrentHashMap<>();

    private static final class Turn {
        final AtomicBoolean stopped = new AtomicBoolean();
        final AtomicInteger seq = new AtomicInteger();
    }

    public AzuraCallService(CallService calls, AzuraReplyService azura, RoomMessageRepository messages,
                            RoomRepository rooms, RoomMemoryService memory, SimpMessagingTemplate messaging,
                            MeterRegistry meters) {
        this.calls = calls;
        this.azura = azura;
        this.messages = messages;
        this.rooms = rooms;
        this.memory = memory;
        this.messaging = messaging;
        this.meters = meters;
    }

    public void add(String roomId, String userId) {
        calls.setAzura(roomId, userId, true);
    }

    public void remove(String roomId, String userId) {
        if (calls.setAzura(roomId, userId, false)) {
            Turn turn = turns.remove(roomId);
            if (turn != null) turn.stopped.set(true);
        }
    }

    /** Someone pressed "Ask Azura" (or let go of it): everyone sees who has her attention. */
    public void listening(String roomId, String userId, String name, boolean listening) {
        if (!calls.isInCall(roomId, userId) || !calls.hasAzura(roomId)) return;
        calls.sendToCall(roomId, CallEvent.azuraListening(roomId, userId, name, listening));
    }

    public void ask(String roomId, String userId, String name, String question) {
        if (!calls.isInCall(roomId, userId) || !calls.hasAzura(roomId)) return;
        String text = question == null ? "" : question.strip();
        if (text.isEmpty()) {
            calls.sendToCall(roomId, CallEvent.azuraListening(roomId, userId, name, false));
            return;
        }
        if (text.length() > MAX_QUESTION_CHARS) text = text.substring(0, MAX_QUESTION_CHARS);

        Turn turn = new Turn();
        if (turns.putIfAbsent(roomId, turn) != null) {
            calls.sendToUser(userId, CallEvent.azuraError(roomId, "Azura is still answering. Wait for her to finish."));
            calls.sendToCall(roomId, CallEvent.azuraListening(roomId, userId, name, false));
            return;
        }
        Counter.builder("azura.voice.asks").description("Questions asked to Azura in voice calls")
                .register(meters).increment();

        postQuestion(roomId, userId, name, text);
        calls.sendToCall(roomId, CallEvent.azuraAsked(roomId, userId, name, text));

        String roomName = rooms.findByIdAndDeletedAtIsNull(roomId).map(Room::getName).orElse(null);
        azura.requestVoiceReply(roomId, userId, roomName, new AzuraReplyService.VoiceSink() {
            @Override
            public void sentence(String sentence) {
                if (!turn.stopped.get()) {
                    calls.sendToCall(roomId, CallEvent.azuraSay(roomId, sentence, turn.seq.getAndIncrement()));
                }
            }

            @Override
            public void done() {
                turns.remove(roomId, turn);
                if (!turn.stopped.get()) calls.sendToCall(roomId, CallEvent.azuraDone(roomId));
            }

            @Override
            public void failed(String message) {
                turns.remove(roomId, turn);
                calls.sendToUser(userId, CallEvent.azuraError(roomId, message));
                calls.sendToCall(roomId, CallEvent.azuraDone(roomId));
            }
        });
    }

    /** Cut Azura off: no more sentences are sent, and everyone stops speaking. Her full answer stays in chat. */
    public void stop(String roomId, String userId, String name) {
        if (!calls.isInCall(roomId, userId)) return;
        Turn turn = turns.get(roomId);
        if (turn != null) turn.stopped.set(true);
        calls.sendToCall(roomId, CallEvent.azuraStop(roomId, userId, name));
    }

    /** The question goes into the chat as the asker's own message, so it's on record and is Azura's context. */
    private void postQuestion(String roomId, String userId, String name, String text) {
        RoomMessage msg = messages.save(RoomMessage.builder()
                .roomId(roomId)
                .senderId(userId)
                .content(VOICE_PREFIX + text)
                .messageType("TEXT")
                .build());
        memory.onMessageSaved(msg);
        messaging.convertAndSend("/topic/room/" + roomId, ChatMessage.chat(msg.getId(), userId, name, msg.getContent()));
    }
}
