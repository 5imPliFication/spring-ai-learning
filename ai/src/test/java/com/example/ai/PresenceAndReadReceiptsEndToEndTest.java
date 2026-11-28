package com.example.ai;

import com.example.ai.dto.ReadRequest;
import com.example.ai.support.StompTestClient;
import com.example.ai.support.TestcontainersConfig;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;

import static com.example.ai.support.StompTestClient.next;
import static com.example.ai.support.StompTestClient.ofType;
import static org.assertj.core.api.Assertions.assertThat;

/** Presence and read receipts over a real server and real STOMP sessions. The test profile's offline grace is 300 ms. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import(TestcontainersConfig.class)
class PresenceAndReadReceiptsEndToEndTest {

    @LocalServerPort
    int port;

    StompTestClient client;

    @BeforeEach
    void setUp() {
        client = new StompTestClient(port);
    }

    private Long sendChat(StompSession session, String roomId, BlockingQueue<Map<String, Object>> room, String text)
            throws Exception {
        session.send("/app/chat/" + roomId, Map.of("content", text, "type", "CHAT"));
        return ((Number) next(room, e -> "CHAT".equals(e.get("type")) && text.equals(e.get("content")))
                .get("messageId")).longValue();
    }

    @Test
    void roomMembersSeeEachOtherComeOnlineAndGoOffline() throws Exception {
        var alice = client.register("alice");
        var bob = client.register("bob");
        String roomId = client.createRoom(alice);
        client.join(bob, roomId);

        BlockingQueue<Map<String, Object>> aliceRoom = client.subscribe(client.connect(alice), "/topic/room/" + roomId);

        StompSession bobTab1 = client.connect(bob);
        Map<String, Object> online = next(aliceRoom, e -> "PRESENCE".equals(e.get("type")) && bob.userId().equals(e.get("userId")));
        assertThat(online).containsEntry("online", true);

        String members = client.get("/api/v1/rooms/" + roomId + "/members", alice);
        List<Boolean> bobOnline = JsonPath.read(members, "$[?(@.userId == '" + bob.userId() + "')].online");
        assertThat(bobOnline).containsExactly(true);

        // A second tab doesn't announce anything; closing one of two tabs doesn't make Bob offline.
        StompSession bobTab2 = client.connect(bob);
        bobTab1.disconnect();
        Thread.sleep(800);
        assertThat(aliceRoom.stream().filter(e -> "PRESENCE".equals(e.get("type"))).toList())
                .as("no presence change while another tab is still open").isEmpty();

        bobTab2.disconnect();
        Map<String, Object> offline = next(aliceRoom, e -> "PRESENCE".equals(e.get("type")) && bob.userId().equals(e.get("userId")));
        assertThat(offline).containsEntry("online", false);
        assertThat(offline.get("lastSeenAt")).isNotNull();
    }

    @Test
    void readReceiptsMoveForwardOnlyAndAreBroadcast() throws Exception {
        var alice = client.register("reader");
        var bob = client.register("writer");
        String roomId = client.createRoom(alice);
        client.join(bob, roomId);

        StompSession bobSession = client.connect(bob);
        BlockingQueue<Map<String, Object>> bobRoom = client.subscribe(bobSession, "/topic/room/" + roomId);
        StompSession aliceSession = client.connect(alice);
        BlockingQueue<Map<String, Object>> aliceRoom = client.subscribe(aliceSession, "/topic/room/" + roomId);

        Long first = sendChat(bobSession, roomId, bobRoom, "first");
        Long second = sendChat(bobSession, roomId, bobRoom, "second");

        aliceSession.send("/app/read/" + roomId, new ReadRequest(second));
        Map<String, Object> read = next(bobRoom, ofType("READ"));
        assertThat(read).containsEntry("userId", alice.userId());
        assertThat(((Number) read.get("lastReadMessageId")).longValue()).isEqualTo(second);

        // Going backwards is a no-op: no event, and the snapshot keeps the newer position.
        aliceSession.send("/app/read/" + roomId, new ReadRequest(first));
        Thread.sleep(500);
        assertThat(bobRoom.stream().filter(e -> "READ".equals(e.get("type"))).toList()).isEmpty();

        String state = client.get("/api/v1/rooms/" + roomId + "/read-state", bob);
        List<Integer> positions = JsonPath.read(state, "$[?(@.userId == '" + alice.userId() + "')].lastReadMessageId");
        assertThat(positions).containsExactly(second.intValue());
        assertThat(aliceRoom).isNotNull();
    }

    @Test
    void cannotMarkReadInARoomYouAreNotIn_orWithAnotherRoomsMessage() throws Exception {
        var owner = client.register("owner");
        var outsider = client.register("outsider");
        String roomId = client.createRoom(owner);
        String otherRoom = client.createRoom(outsider);

        StompSession ownerSession = client.connect(owner);
        BlockingQueue<Map<String, Object>> ownerRoom = client.subscribe(ownerSession, "/topic/room/" + roomId);
        Long msg = sendChat(ownerSession, roomId, ownerRoom, "private");

        StompSession outsiderSession = client.connect(outsider);
        outsiderSession.send("/app/read/" + roomId, new ReadRequest(msg)); // rejected by the interceptor
        // A member of otherRoom pointing at a message from roomId: ignored.
        outsiderSession.send("/app/read/" + otherRoom, new ReadRequest(msg));

        assertThat(ownerRoom.poll(1, TimeUnit.SECONDS)).as("no READ event leaked").isNull();
        String state = client.get("/api/v1/rooms/" + otherRoom + "/read-state", outsider);
        assertThat((List<?>) JsonPath.read(state, "$")).isEmpty();
    }
}
