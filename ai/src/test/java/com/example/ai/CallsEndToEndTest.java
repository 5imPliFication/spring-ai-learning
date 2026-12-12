package com.example.ai;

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
import static org.assertj.core.api.Assertions.assertThat;

/** Voice-call signaling over a real server and real STOMP sessions. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import(TestcontainersConfig.class)
class CallsEndToEndTest {

    @LocalServerPort
    int port;

    StompTestClient client;

    @BeforeEach
    void setUp() {
        client = new StompTestClient(port);
    }

    @SuppressWarnings("unchecked")
    private static List<String> participantIds(Map<String, Object> state) {
        return ((List<Map<String, Object>>) state.get("participants")).stream()
                .map(p -> (String) p.get("userId")).toList();
    }

    @Test
    void membersJoinRelaySignalsAndLeave() throws Exception {
        var alice = client.register("caller");
        var bob = client.register("callee");
        var carol = client.register("lurker");
        String roomId = client.createRoom(alice);
        client.join(bob, roomId);
        client.join(carol, roomId);

        StompSession aliceWs = client.connect(alice);
        StompSession bobWs = client.connect(bob);
        StompSession carolWs = client.connect(carol);
        BlockingQueue<Map<String, Object>> aliceCalls = client.subscribe(aliceWs, "/user/queue/calls");
        BlockingQueue<Map<String, Object>> carolCalls = client.subscribe(carolWs, "/user/queue/calls");
        BlockingQueue<Map<String, Object>> bobSignals = client.subscribe(bobWs, "/user/queue/call-signal");

        aliceWs.send("/app/call/" + roomId + "/join", Map.of("clientId", "alice-tab"));
        bobWs.send("/app/call/" + roomId + "/join", Map.of("clientId", "bob-tab"));

        // Carol isn't in the call but sees who is.
        Map<String, Object> state = next(carolCalls, e -> "STATE".equals(e.get("type")) && participantIds(e).size() == 2);
        assertThat(participantIds(state)).containsExactlyInAnyOrder(alice.userId(), bob.userId()); // two sessions: either may land first

        String snapshot = client.get("/api/v1/calls", carol);
        assertThat(JsonPath.<List<String>>read(snapshot, "$['" + roomId + "'][*].userId"))
                .containsExactlyInAnyOrder(alice.userId(), bob.userId());

        aliceWs.send("/app/call/" + roomId + "/signal",
                Map.of("to", bob.userId(), "kind", "offer", "data", Map.of("type", "offer", "sdp", "v=0")));
        Map<String, Object> offer = next(bobSignals, e -> "offer".equals(e.get("kind")));
        assertThat(offer).containsEntry("from", alice.userId()).containsEntry("roomId", roomId);
        assertThat((Map<String, Object>) offer.get("data")).containsEntry("sdp", "v=0");

        // Carol can't push signals into a call she isn't in.
        carolWs.send("/app/call/" + roomId + "/signal",
                Map.of("to", bob.userId(), "kind", "offer", "data", Map.of("sdp", "evil")));
        Thread.sleep(500);
        assertThat(bobSignals).isEmpty();

        // Forget the join-time updates, so the next one-person STATE can only be the one after Bob drops.
        next(aliceCalls, e -> "STATE".equals(e.get("type")) && participantIds(e).size() == 2);
        aliceCalls.clear();
        bobWs.disconnect();
        Map<String, Object> afterDrop = next(aliceCalls, e -> "STATE".equals(e.get("type")) && participantIds(e).size() == 1);
        assertThat(participantIds(afterDrop)).containsExactly(alice.userId());
    }

    @Test
    void outsidersCannotJoin() throws Exception {
        var alice = client.register("owner");
        var mallory = client.register("outsider");
        String roomId = client.createRoom(alice);

        StompSession aliceWs = client.connect(alice);
        BlockingQueue<Map<String, Object>> aliceCalls = client.subscribe(aliceWs, "/user/queue/calls");
        client.connect(mallory).send("/app/call/" + roomId + "/join", Map.of("clientId", "x"));

        assertThat(aliceCalls.poll(1, TimeUnit.SECONDS)).isNull();
        assertThat(client.get("/api/v1/calls", alice)).isEqualTo("{}");
    }

    @Test
    void iceServersAreServed() throws Exception {
        var alice = client.register("ice");
        String json = client.get("/api/v1/calls/ice-servers", alice);
        assertThat(JsonPath.<List<String>>read(json, "$.iceServers[0].urls")).isNotEmpty();
    }

}
