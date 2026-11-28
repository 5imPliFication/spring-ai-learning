package com.example.ai;

import com.example.ai.entity.RoomMessage;
import com.example.ai.repository.RoomMessageRepository;
import com.example.ai.support.IntegrationTest;
import com.example.ai.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@IntegrationTest
class MessagePaginationIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    RoomMessageRepository messages;

    private String createRoom(TestUsers.Registered owner) throws Exception {
        String json = mvc.perform(post("/api/v1/rooms").header("Authorization", owner.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"history\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    private List<Long> seed(String roomId, String senderId, int count) {
        return IntStream.range(0, count)
                .mapToObj(i -> messages.save(RoomMessage.builder()
                        .roomId(roomId).senderId(senderId).content("msg " + i).messageType("TEXT").build()).getId())
                .toList();
    }

    private List<Integer> page(TestUsers.Registered user, String roomId, String query) throws Exception {
        String json = mvc.perform(get("/api/v1/rooms/{id}/messages" + query, roomId)
                        .header("Authorization", user.bearer()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$[*].id");
    }

    private static List<Long> longs(List<Integer> ids) {
        return ids.stream().map(Integer::longValue).toList();
    }

    @Test
    void pagesWalkBackwardsThroughHistoryOldestFirstWithoutGapsOrOverlap() throws Exception {
        var owner = TestUsers.register(mvc, "pager");
        String roomId = createRoom(owner);
        List<Long> ids = seed(roomId, owner.userId(), 25);

        List<Long> newest = longs(page(owner, roomId, "?limit=10"));
        assertThat(newest).as("newest page, oldest first").isEqualTo(ids.subList(15, 25));

        List<Long> older = longs(page(owner, roomId, "?limit=10&before=" + newest.getFirst()));
        assertThat(older).isEqualTo(ids.subList(5, 15));

        List<Long> oldest = longs(page(owner, roomId, "?limit=10&before=" + older.getFirst()));
        assertThat(oldest).as("a short page means the start of the room").isEqualTo(ids.subList(0, 5));

        List<Long> all = new ArrayList<>(oldest);
        all.addAll(older);
        all.addAll(newest);
        assertThat(all).isEqualTo(ids);
    }

    @Test
    void defaultsTo50AndCapsLimitAt100() throws Exception {
        var owner = TestUsers.register(mvc, "capper");
        String roomId = createRoom(owner);
        seed(roomId, owner.userId(), 120);

        assertThat(page(owner, roomId, "")).hasSize(50);
        assertThat(page(owner, roomId, "?limit=500")).hasSize(100);
        assertThat(page(owner, roomId, "?limit=0")).hasSize(1);
    }

    @Test
    void replyPreviewResolvesOriginalOutsideThePage() throws Exception {
        var owner = TestUsers.register(mvc, "replier");
        String roomId = createRoom(owner);
        Long original = seed(roomId, owner.userId(), 1).getFirst();
        seed(roomId, owner.userId(), 5);
        messages.save(RoomMessage.builder().roomId(roomId).senderId(owner.userId())
                .content("answer").messageType("TEXT").replyToId(original).build());

        String json = mvc.perform(get("/api/v1/rooms/{id}/messages?limit=1", roomId)
                        .header("Authorization", owner.bearer()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat((String) JsonPath.read(json, "$[0].replyToContent")).isEqualTo("msg 0");
        assertThat((String) JsonPath.read(json, "$[0].replyToSenderName")).isEqualTo("replier");
    }

    @Test
    void nonMembersCannotPage() throws Exception {
        var owner = TestUsers.register(mvc, "pgowner");
        var outsider = TestUsers.register(mvc, "pgout");
        String roomId = createRoom(owner);
        Long id = seed(roomId, owner.userId(), 3).getLast();

        mvc.perform(get("/api/v1/rooms/{id}/messages?before=" + id, roomId).header("Authorization", outsider.bearer()))
                .andExpect(status().isBadRequest());
    }
}
