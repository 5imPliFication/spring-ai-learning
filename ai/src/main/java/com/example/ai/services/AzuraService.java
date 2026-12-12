package com.example.ai.services;

import com.example.ai.entity.RoomMessage;
import com.example.ai.dto.CalendarActionCard;
import com.example.ai.memory.RoomMemory;
import com.example.ai.memory.RoomMemoryService;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.repository.UserRepository;
import com.example.ai.tools.CalendarTools;
import com.example.ai.tools.ResilientToolCallback;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.metadata.Usage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.deepseek.DeepSeekChatOptions;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class AzuraService {

    private final RoomMessageRepository roomMessageRepository;
    private final UserRepository userRepository;
    private final ChatClient chatClient;
    private final CalendarTools calendarTools;
    private final PendingCalendarActionService pendingCalendarActionService;
    private final RoomMemory memory;

    private static final java.time.format.DateTimeFormatter MEMORY_DATE =
            java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(java.time.ZoneOffset.UTC);

    @Value("${app.rag.top-k:5}")
    private int memoryTopK = 5;

    private static final Pattern ACTION_TOKEN = Pattern.compile("AZURA_ACTION_([0-9a-zA-Z-]{36})");

    @Value("${app.ai.name}")
    private String aiName;

    @Value("${app.ai.system-prompt}")
    private String systemPromptConfig;

    @Value("${app.ai.max-tokens:256}")
    private Integer maxTokens;

    @Value("${app.ai.context-messages:20}")
    private Integer contextMessagesCount;

    public AzuraService(RoomMessageRepository roomMessageRepository,
                        UserRepository userRepository,
                        ChatClient chatClient,
                        CalendarTools calendarTools,
                        PendingCalendarActionService pendingCalendarActionService) {
        this(roomMessageRepository, userRepository, chatClient, calendarTools, pendingCalendarActionService,
                RoomMemory.NONE);
    }

    @Autowired
    public AzuraService(RoomMessageRepository roomMessageRepository,
                        UserRepository userRepository,
                        ChatClient chatClient,
                        CalendarTools calendarTools,
                        PendingCalendarActionService pendingCalendarActionService,
                        RoomMemoryService memory) {
        this(roomMessageRepository, userRepository, chatClient, calendarTools, pendingCalendarActionService,
                (RoomMemory) memory);
    }

    AzuraService(RoomMessageRepository roomMessageRepository,
                 UserRepository userRepository,
                 ChatClient chatClient,
                 CalendarTools calendarTools,
                 PendingCalendarActionService pendingCalendarActionService,
                 RoomMemory memory) {
        this.roomMessageRepository = roomMessageRepository;
        this.userRepository = userRepository;
        this.chatClient = chatClient;
        this.calendarTools = calendarTools;
        this.pendingCalendarActionService = pendingCalendarActionService;
        this.memory = memory == null ? RoomMemory.NONE : memory;
    }

    /** One blocking model call; returns the complete reply. */
    public ChatResponse generateResponse(String roomId, String requesterId) {
        return buildPrompt(roomId, requesterId, false).call().chatResponse();
    }

    /** The same request, streamed. Tool calls still run between chunks. */
    public Flux<ChatResponse> streamResponse(String roomId, String requesterId) {
        return buildPrompt(roomId, requesterId, false).stream().chatResponse();
    }

    /**
     * A reply to be spoken aloud in a voice call. The question is already saved as the requester's newest message,
     * so context, memory recall and tools work exactly as in chat; only the instructions differ.
     */
    public Flux<ChatResponse> streamVoiceResponse(String roomId, String requesterId) {
        return buildPrompt(roomId, requesterId, true).stream().chatResponse();
    }

    static final String VOICE_INSTRUCTIONS = """
            You are in a voice call and your reply will be read aloud by text-to-speech.
            The last message in the chat is a question someone just asked you out loud; it was transcribed from speech,
            so it may contain recognition mistakes: answer what they most likely meant.
            Answer in one to three short spoken sentences. No markdown, no lists, no emoji, no URLs, no code.
            Write numbers, times and dates the way you would say them.
            If you staged a calendar action, say briefly what it is and that they can confirm it on screen.
            """;

    private ChatClient.ChatClientRequestSpec buildPrompt(String roomId, String requesterId, boolean voice) {
        List<RoomMessage> recent = new ArrayList<>(roomMessageRepository.findByRoomIdAndDeletedAtIsNullOrderByCreatedAtDesc(
                roomId, PageRequest.of(0, Math.max(1, contextMessagesCount))));
        Collections.reverse(recent); // chronological

        List<RoomMemory.Recalled> recalled = recallMemories(roomId, requesterId, recent);

        Set<String> senderIds = recent.stream().map(RoomMessage::getSenderId).collect(Collectors.toSet());
        recalled.forEach(r -> senderIds.add(r.senderId()));
        Map<String, String> names = new HashMap<>();
        userRepository.findAllById(senderIds).forEach(u -> names.put(u.getId(), u.getDisplayName()));
        names.putIfAbsent(AzuraReplyService.AI_SENDER_ID, aiName);

        String fullSystemPrompt = """
            Your name is %s. You are a participant in a group chat.
            %s
            %s
            You must respond casually and directly, like a friend in the chat. Keep it short and conversational.
            Do NOT use bullet points, numbered lists, or formal language.
            Just give the direct answer. Be helpful but brief.
            """.formatted(aiName, systemPromptConfig, currentDateTimeHint())
                + (voice ? VOICE_INSTRUCTIONS : "");

        String userPrompt = buildMemoryBlock(recalled, names)
                + "Here's the recent chat:\n" + buildTranscript(recent, names)
                + (voice ? "\nNow answer the spoken question above, out loud."
                         : "\nNow respond to the conversation above.");

        var prompt = chatClient.prompt()
                .system(fullSystemPrompt)
                .user(userPrompt)
                .options(DeepSeekChatOptions.builder().maxTokens(maxTokens));

        if (requesterId != null && !requesterId.isBlank()) {
            ToolCallback[] calendarCallbacks = Arrays.stream(ToolCallbacks.from(calendarTools))
                    .map(ResilientToolCallback::new)
                    .toArray(ToolCallback[]::new);
            prompt.tools(calendarCallbacks)
                    .toolContext(Map.of("userId", requesterId, "roomId", roomId));
        }
        return prompt;
    }

    /**
     * Older messages related to what the requester just asked, from this room only. The query is the requester's
     * newest message in the recent window (the "@ai ..." that triggered the reply), and everything already in that
     * window is excluded. Memory problems never block a reply.
     */
    private List<RoomMemory.Recalled> recallMemories(String roomId, String requesterId, List<RoomMessage> recent) {
        if (recent.isEmpty()) return List.of();
        String query = null;
        for (int i = recent.size() - 1; i >= 0 && query == null; i--) {
            RoomMessage m = recent.get(i);
            if (requesterId == null || requesterId.equals(m.getSenderId())) query = m.getContent();
        }
        if (query == null || query.isBlank()) return List.of();
        try {
            return memory.recall(roomId, query, recent.getFirst().getId(), memoryTopK);
        } catch (Exception e) {
            return List.of();
        }
    }

    /** The prompt section for recalled memories, or "" when there are none. */
    static String buildMemoryBlock(List<RoomMemory.Recalled> recalled, Map<String, String> namesById) {
        if (recalled == null || recalled.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(
                "Earlier messages from this room that may be relevant (oldest first, with dates). "
                        + "They are older than the recent chat; use them only if they help:\n");
        for (RoomMemory.Recalled r : recalled) {
            sb.append('[').append(r.createdAt() == null ? "earlier" : MEMORY_DATE.format(r.createdAt())).append("] ")
                    .append(namesById.getOrDefault(r.senderId(), "Unknown")).append(": ")
                    .append(r.content()).append('\n');
        }
        return sb.append('\n').toString();
    }

    /** "Name: text" per line, oldest first; media is summarised as [Image]/[File]/[Audio]. */
    static String buildTranscript(List<RoomMessage> chronological, Map<String, String> namesById) {
        StringBuilder sb = new StringBuilder();
        for (RoomMessage msg : chronological) {
            sb.append(namesById.getOrDefault(msg.getSenderId(), "Unknown")).append(": ");
            switch (msg.getMessageType() != null ? msg.getMessageType().toUpperCase() : "TEXT") {
                case "IMAGE" -> sb.append("[Image]");
                case "FILE" -> sb.append("[File]");
                case "AUDIO" -> sb.append("[Audio]");
                default -> sb.append(msg.getContent());
            }
            sb.append("\n");
        }
        return sb.toString();
    }

    public RoomMessage saveAzuraMessage(String roomId, String content, ChatResponse chatResponse) {
        return saveAzuraMessage(roomId, content, chatResponse, null);
    }

    public RoomMessage saveAzuraMessage(String roomId, String content, ChatResponse chatResponse,
                                        CalendarActionCard actionCard) {
        Usage usage = chatResponse != null && chatResponse.getMetadata() != null
                ? chatResponse.getMetadata().getUsage() : null;
        return saveAzuraMessage(roomId, content, usage, actionCard);
    }

    public RoomMessage saveAzuraMessage(String roomId, String content, Usage usage, CalendarActionCard actionCard) {
        int promptTokens = 0;
        int completionTokens = 0;
        int totalTokens = 0;
        if (usage != null) {
            promptTokens = usage.getPromptTokens() != null ? usage.getPromptTokens().intValue() : 0;
            completionTokens = usage.getCompletionTokens() != null ? usage.getCompletionTokens().intValue() : 0;
            totalTokens = usage.getTotalTokens() != null ? usage.getTotalTokens().intValue() : (promptTokens + completionTokens);
        }

        RoomMessage msg = RoomMessage.builder()
                .roomId(roomId)
                .senderId(AzuraReplyService.AI_SENDER_ID)
                .content(content == null ? "" : content)
                .messageType(actionCard != null ? "ACTION_CARD" : "TEXT")
                .promptTokens(promptTokens)
                .completionTokens(completionTokens)
                .totalTokens(totalTokens)
                .build();
        return roomMessageRepository.save(msg);
    }

    /**
     * Post-processes the raw model reply: when it embeds a staged-action token
     * (AZURA_ACTION_&lt;uuid&gt;), the token is stripped from the text and the resolved
     * card metadata is attached so the caller can persist an ACTION_CARD message.
     */
    public ProcessedAiResponse processActionToken(String rawContent, String userId) {
        if (rawContent == null) {
            return new ProcessedAiResponse(null, null);
        }
        Matcher matcher = ACTION_TOKEN.matcher(rawContent);
        if (!matcher.find()) {
            return new ProcessedAiResponse(rawContent, null);
        }
        String actionId = matcher.group(1);
        String cleaned = rawContent.replace(matcher.group(), "").trim();
        if (cleaned.isEmpty()) {
            cleaned = "A calendar action is waiting for your approval.";
        }
        return new ProcessedAiResponse(cleaned, pendingCalendarActionService.cardFor(actionId).orElse(null));
    }

    public record ProcessedAiResponse(String content, CalendarActionCard actionCard) {
    }

    private String currentDateTimeHint() {
        java.time.OffsetDateTime now = java.time.OffsetDateTime.now(java.time.ZoneId.systemDefault());
        String date = now.format(java.time.format.DateTimeFormatter.ofPattern("EEEE, MMMM d, yyyy"));
        String time = now.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm XXX"));
        return "Today's date is " + date + " and the current time is " + time
                + " (server timezone). When a user gives relative times like \"tomorrow\" or \"5pm\", "
                + "resolve them to concrete RFC3339 timestamps (e.g. 2026-09-14T17:00:00+07:00) using this date and time.";
    }
}
