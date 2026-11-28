package com.example.ai.controller;

import com.example.ai.config.RoomPresenceTracker;
import com.example.ai.dto.ChatMessage;
import com.example.ai.entity.Room;
import com.example.ai.entity.RoomMember;
import com.example.ai.entity.RoomMessage;
import com.example.ai.entity.User;
import com.example.ai.memory.RoomMemoryService;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.repository.RoomRepository;
import com.example.ai.repository.UserRepository;
import com.example.ai.services.AzuraReplyService;
import com.example.ai.services.MentionService;
import com.example.ai.services.NotificationService;
import com.example.ai.services.RoomNotificationSettingsService;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.stereotype.Controller;

import java.security.Principal;
import java.util.List;
import java.util.Set;

@Controller
@RequiredArgsConstructor
public class ChatWebSocketController {

    private final SimpMessagingTemplate messagingTemplate;
    private final RoomMessageRepository roomMessageRepository;
    private final RoomRepository roomRepository;
    private final RoomMemberRepository roomMemberRepository;
    private final UserRepository userRepository;
    private final AzuraReplyService azuraReplyService;
    private final NotificationService notificationService;
    private final RoomPresenceTracker roomPresenceTracker;
    private final MentionService mentionService;
    private final RoomNotificationSettingsService notificationSettingsService;
    private final RoomMemoryService roomMemory;

    @MessageMapping("/chat/{roomId}")
    public void handleMessage(@DestinationVariable String roomId, Principal principal, ChatMessage message) {
        String senderId = principal instanceof UsernamePasswordAuthenticationToken auth
                && auth.getPrincipal() instanceof User user
                ? user.getId()
                : null;
        if (senderId == null) {
            throw new MessageDeliveryException("Unauthenticated sender");
        }

        String senderName = userRepository.findById(senderId)
                .map(u -> u.getDisplayName())
                .orElse("Unknown");

        String messageType = message.messageType() != null && !message.messageType().isBlank()
                ? message.messageType().toUpperCase()
                : "TEXT";

        Set<String> mentionedUserIds = "TEXT".equals(messageType)
                ? mentionService.extractMentionedUserIds(roomId, senderId, message.content())
                : Set.of();

        // Only replies to messages in this same room; anything else would leak another room's text into the preview.
        RoomMessage replyTo = message.replyToId() == null ? null
                : roomMessageRepository.findById(message.replyToId())
                        .filter(m -> roomId.equals(m.getRoomId()))
                        .orElse(null);
        Long replyToId = replyTo != null ? replyTo.getId() : null;

        RoomMessage msg = RoomMessage.builder()
                .roomId(roomId)
                .senderId(senderId)
                .content(message.content())
                .messageType(messageType)
                .mediaUrl(message.mediaUrl())
                .replyToId(replyToId)
                .build();
        roomMessageRepository.save(msg);
        mentionService.saveMentions(msg, mentionedUserIds);
        roomMemory.onMessageSaved(msg);

        ChatMessage outgoing = ChatMessage.chatMedia(msg.getId(), senderId, senderName, message.content(),
                messageType, message.mediaUrl(), replyToId, List.copyOf(mentionedUserIds));
        if (replyTo != null) {
            outgoing = outgoing.withReplyPreview(
                    userRepository.findById(replyTo.getSenderId()).map(User::getDisplayName).orElse("Unknown"),
                    replyPreviewText(replyTo));
        }
        messagingTemplate.convertAndSend("/topic/room/" + roomId, outgoing);

        Room room = roomRepository.findById(roomId).orElse(null);

        if (room != null && "DIRECT".equalsIgnoreCase(room.getType())) {
            roomMemberRepository.findByRoomId(roomId).stream()
                    .map(RoomMember::getUserId)
                    .filter(recipientId -> !recipientId.equals(senderId))
                    .findFirst()
                    .ifPresent(recipientId -> {
                        boolean wasMentioned = mentionedUserIds.contains(recipientId);
                        if (!roomPresenceTracker.isViewing(recipientId, roomId)
                                && notificationSettingsService.shouldNotify(recipientId, roomId, wasMentioned)) {
                            notificationService.create(
                                    recipientId,
                                    "DM_MESSAGE",
                                    senderName,
                                    message.content() != null ? message.content() : "New direct message",
                                    senderId,
                                    roomId
                            );
                        }
                    });
        } else {
            fanOutGroupNotifications(room, roomId, senderId, senderName, message, mentionedUserIds);
        }

        if (AzuraReplyService.mentionsAi(message.content())) {
            azuraReplyService.requestReply(roomId, senderId, room != null ? room.getName() : null);
        }
    }

    /** What a reply shows of its original: nothing if deleted, else its text, else a media label. */
    static String replyPreviewText(RoomMessage original) {
        if (original.getDeletedAt() != null) return null;
        if (original.getContent() != null && !original.getContent().isBlank()) return original.getContent();
        if (original.getMediaUrl() == null) return null;
        return switch (original.getMessageType() == null ? "" : original.getMessageType()) {
            case "IMAGE" -> "[Image]";
            case "AUDIO" -> "[Audio]";
            default -> "[File]";
        };
    }

    private void fanOutGroupNotifications(Room room, String roomId, String senderId, String senderName,
                                          ChatMessage message, Set<String> mentionedUserIds) {
        String roomName = room != null ? room.getName() : "a room";
        String preview = message.content() != null ? message.content() : "Sent an attachment";

        for (RoomMember member : roomMemberRepository.findByRoomId(roomId)) {
            String recipientId = member.getUserId();
            if (recipientId.equals(senderId)) continue;
            if (roomPresenceTracker.isViewing(recipientId, roomId)) continue;

            boolean wasMentioned = mentionedUserIds.contains(recipientId);

            if (wasMentioned) {
                // Mentions break through MENTIONS_ONLY but still respect MUTED
                if (!notificationSettingsService.shouldNotify(recipientId, roomId, true)) continue;
                notificationService.create(
                        recipientId,
                        "MENTION",
                        senderName + " mentioned you in #" + roomName,
                        preview,
                        senderId,
                        roomId
                );
            } else if (notificationSettingsService.shouldNotify(recipientId, roomId, false)) {
                notificationService.create(
                        recipientId,
                        "GROUP_MESSAGE",
                        senderName + " in #" + roomName,
                        preview,
                        senderId,
                        roomId
                );
            }
        }
    }
}
