package com.example.ai.services;

import com.example.ai.dto.ReadReceipt;
import com.example.ai.entity.RoomMember;
import com.example.ai.repository.RoomMemberRepository;
import com.example.ai.repository.RoomMessageRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Read receipts: each member's newest seen message per room.
 * The cursor only moves forward, and only to a message of that same room; each real move is broadcast
 * to the room as a {@link ReadReceipt} event and also advances the unread-count cursor.
 */
@Service
@RequiredArgsConstructor
public class ReadReceiptService {

    private final RoomMemberRepository roomMembers;
    private final RoomMessageRepository messages;
    private final RoomNotificationSettingsService notificationSettings;
    private final SimpMessagingTemplate messaging;

    /** Returns true if the cursor moved (and an event was sent). Non-members and foreign message ids are ignored. */
    @Transactional
    public boolean markRead(String roomId, String userId, Long messageId) {
        if (roomId == null || userId == null || messageId == null || messageId <= 0) return false;
        boolean inRoom = messages.findById(messageId).map(m -> roomId.equals(m.getRoomId())).orElse(false);
        if (!inRoom) return false;

        Instant now = Instant.now();
        if (roomMembers.advanceReadCursor(roomId, userId, messageId, now) == 0) return false;

        notificationSettings.markRoomRead(userId, roomId);
        messaging.convertAndSend("/topic/room/" + roomId, ReadReceipt.event(userId, messageId, now));
        return true;
    }

    /** Everyone's position in the room (members who never read anything are left out). */
    @Transactional(readOnly = true)
    public List<ReadReceipt> readState(String roomId) {
        return roomMembers.findByRoomId(roomId).stream()
                .filter(m -> m.getLastReadMessageId() != null)
                .map(this::snapshot)
                .toList();
    }

    private ReadReceipt snapshot(RoomMember m) {
        return new ReadReceipt(null, m.getUserId(), m.getLastReadMessageId(), m.getLastReadAt());
    }
}
