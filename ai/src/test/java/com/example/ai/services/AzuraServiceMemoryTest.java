package com.example.ai.services;

import com.example.ai.entity.RoomMessage;
import com.example.ai.entity.User;
import com.example.ai.memory.RoomMemory;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.repository.UserRepository;
import com.example.ai.tools.CalendarTools;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.deepseek.DeepSeekChatOptions;
import org.springframework.data.domain.Pageable;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyIterable;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** How recalled memories reach the prompt. Retrieval itself is covered by RoomMemoryIntegrationTest. */
class AzuraServiceMemoryTest {

    RoomMessageRepository messages = mock(RoomMessageRepository.class);
    UserRepository users = mock(UserRepository.class);
    ChatModel model = mock(ChatModel.class);
    RoomMemory memory = mock(RoomMemory.class);
    AzuraService service;

    @BeforeEach
    void setUp() {
        when(model.getOptions()).thenReturn(DeepSeekChatOptions.builder().build());
        when(model.getDefaultOptions()).thenReturn(DeepSeekChatOptions.builder().build());
        when(model.call(any(Prompt.class))).thenReturn(new ChatResponse(List.of(new Generation(new AssistantMessage("ok")))));
        var calendarTools = new CalendarTools(mock(GoogleOAuthService.class), new PendingCalendarActionService());
        service = new AzuraService(messages, users, ChatClient.builder(model).build(), calendarTools,
                new PendingCalendarActionService(), memory);
        ReflectionTestUtils.setField(service, "aiName", "Azura");
        ReflectionTestUtils.setField(service, "systemPromptConfig", "Be nice.");
        ReflectionTestUtils.setField(service, "maxTokens", 300);
        ReflectionTestUtils.setField(service, "contextMessagesCount", 20);

        // Newest first, as the repository returns them.
        when(messages.findByRoomIdAndDeletedAtIsNullOrderByCreatedAtDesc(eq("room1"), any(Pageable.class)))
                .thenReturn(new ArrayList<>(List.of(
                        msg(103L, "u1", "@ai what should we order for Sam?"),
                        msg(102L, "u2", "dinner at mine on friday"),
                        msg(101L, "u1", "who's in?"))));
        when(users.findAllById(anyIterable())).thenReturn(List.of(
                User.builder().id("u1").displayName("Alice").build(),
                User.builder().id("u2").displayName("Bob").build(),
                User.builder().id("u3").displayName("Cara").build()));
    }

    private static RoomMessage msg(Long id, String sender, String content) {
        return RoomMessage.builder().id(id).senderId(sender).messageType("TEXT").content(content).build();
    }

    private String userPrompt() {
        var prompt = ArgumentCaptor.forClass(Prompt.class);
        verify(model).call(prompt.capture());
        return prompt.getValue().getUserMessage().getText();
    }

    @Test
    void asksMemoryWithTheRequestersQuestionAndExcludesTheRecentWindow() {
        when(memory.recall(anyString(), anyString(), anyLong(), anyInt())).thenReturn(List.of());

        service.generateResponse("room1", "u1");

        verify(memory).recall("room1", "@ai what should we order for Sam?", 101L, 5);
        assertThat(userPrompt()).doesNotContain("Earlier messages").startsWith("Here's the recent chat:");
    }

    @Test
    void putsRecalledMessagesBeforeTheRecentChatWithDatesAndNames() {
        when(memory.recall(anyString(), anyString(), anyLong(), anyInt())).thenReturn(List.of(
                new RoomMemory.Recalled(12L, "u3", "Sam is allergic to peanuts", Instant.parse("2026-09-02T10:00:00Z"), 0.71)));

        service.generateResponse("room1", "u1");

        String user = userPrompt();
        assertThat(user).contains("Earlier messages from this room that may be relevant")
                .contains("[2026-09-02] Cara: Sam is allergic to peanuts");
        assertThat(user.indexOf("peanuts")).isLessThan(user.indexOf("Here's the recent chat"));
    }

    @Test
    void aMemoryFailureNeverBlocksTheReply() {
        when(memory.recall(anyString(), anyString(), anyLong(), anyInt())).thenThrow(new IllegalStateException("db down"));

        ChatResponse response = service.generateResponse("room1", "u1");

        assertThat(response.getResult().getOutput().getText()).isEqualTo("ok");
        assertThat(userPrompt()).doesNotContain("Earlier messages");
    }

    @Test
    void memoryBlockIsEmptyWithoutRecalls() {
        assertThat(AzuraService.buildMemoryBlock(List.of(), Map.of())).isEmpty();
    }
}
