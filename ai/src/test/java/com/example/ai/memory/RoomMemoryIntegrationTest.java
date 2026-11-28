package com.example.ai.memory;

import com.example.ai.entity.Room;
import com.example.ai.entity.RoomMessage;
import com.example.ai.entity.User;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.repository.RoomRepository;
import com.example.ai.repository.UserRepository;
import com.example.ai.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

@IntegrationTest
class RoomMemoryIntegrationTest {

    @Autowired
    RoomMemoryService memory;

    @Autowired
    RoomMessageRepository messages;

    @Autowired
    RoomRepository rooms;

    @Autowired
    UserRepository users;

    @Autowired
    JdbcTemplate jdbc;

    String userId;

    @BeforeEach
    void ready() {
        await().until(memory::isReady);
        userId = UUID.randomUUID().toString();
        users.save(User.builder().id(userId).username("mem_" + userId.substring(0, 8)).password("x")
                .displayName("Mia").role("USER").build());
    }

    private String room() {
        String id = UUID.randomUUID().toString();
        rooms.save(Room.builder().id(id).name("memory test").type("GROUP").createdBy(userId).build());
        return id;
    }

    private RoomMessage say(String roomId, String senderId, String text) {
        return messages.save(RoomMessage.builder().roomId(roomId).senderId(senderId).content(text).messageType("TEXT").build());
    }

    private void embedAll() {
        while (memory.backfillBatch() > 0) {
            // keep going until nothing is left
        }
    }

    @Test
    void recallsRelevantOlderMessagesFromTheSameRoomOnly() {
        String roomId = room();
        String otherRoom = room();
        RoomMessage allergy = say(roomId, userId, "Reminder: Sam has a peanut allergy, no peanut dishes please");
        say(roomId, userId, "The quarterly report deadline moved to Thursday");
        say(otherRoom, userId, "My peanut butter recipe needs more peanut");
        RoomMessage recentStart = say(roomId, userId, "ok sounds good everyone");
        embedAll();

        List<RoomMemory.Recalled> hits = memory.recall(roomId, "@ai can we order peanut dishes for Sam?",
                recentStart.getId(), 5);

        assertThat(hits).extracting(RoomMemory.Recalled::messageId).containsExactly(allergy.getId());
        assertThat(hits.getFirst().content()).contains("peanut allergy");
        assertThat(hits.getFirst().similarity()).isGreaterThan(0.35);
    }

    @Test
    void neverRecallsDeletedMessagesOrTheRecentWindow() {
        String roomId = room();
        RoomMessage deleted = say(roomId, userId, "secret launch codes for the rocket party");
        RoomMessage recent = say(roomId, userId, "rocket party planning starts now");
        embedAll();
        deleted.setDeletedAt(Instant.now());
        messages.save(deleted);

        assertThat(memory.recall(roomId, "rocket party plans", recent.getId(), 5)).isEmpty();
        assertThat(memory.recall(roomId, "rocket party plans", recent.getId() + 1, 5))
                .extracting(RoomMemory.Recalled::messageId).containsExactly(recent.getId());
    }

    @Test
    void embedsNewMessagesInTheBackgroundButNotTheAiOrShortOrMediaMessages() {
        String roomId = room();
        RoomMessage human = say(roomId, userId, "The cabin booking is confirmed for the long weekend");
        RoomMessage ai = say(roomId, "ai-bot", "Great, the cabin booking sounds lovely for the weekend");
        RoomMessage shortOne = say(roomId, userId, "ok cool");
        RoomMessage media = messages.save(RoomMessage.builder().roomId(roomId).senderId(userId)
                .content("photo of the cabin booking page").messageType("IMAGE").mediaUrl("http://x/y.png").build());

        memory.onMessageSaved(human);
        memory.onMessageSaved(ai);
        memory.onMessageSaved(shortOne);
        memory.onMessageSaved(media);

        await().until(() -> stored(human.getId()));
        assertThat(stored(ai.getId())).isFalse();
        assertThat(stored(shortOne.getId())).isFalse();
        assertThat(stored(media.getId())).isFalse();
    }

    @Test
    void embeddingsGoAwayWithTheirMessage() {
        String roomId = room();
        RoomMessage m = say(roomId, userId, "temporary message about the garden project");
        embedAll();
        assertThat(stored(m.getId())).isTrue();

        messages.deleteById(m.getId());
        assertThat(stored(m.getId())).isFalse();
    }

    private boolean stored(Long messageId) {
        Integer n = jdbc.queryForObject("SELECT count(*) FROM message_embeddings WHERE message_id = ?", Integer.class, messageId);
        return n != null && n > 0;
    }
}
