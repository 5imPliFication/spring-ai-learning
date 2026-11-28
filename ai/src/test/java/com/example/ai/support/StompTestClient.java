package com.example.ai.support;

import com.jayway.jsonpath.JsonPath;
import org.springframework.messaging.converter.JacksonJsonMessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.springframework.web.socket.sockjs.client.SockJsClient;
import org.springframework.web.socket.sockjs.client.WebSocketTransport;

import java.lang.reflect.Type;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;

import static org.assertj.core.api.Assertions.assertThat;

/** HTTP + STOMP helpers for tests against a real server on a random port. */
public final class StompTestClient {

    public record User(String userId, String token) {
    }

    private final int port;
    private final HttpClient http = HttpClient.newHttpClient();

    public StompTestClient(int port) {
        this.port = port;
    }

    public User register(String prefix) throws Exception {
        String name = prefix + "_" + UUID.randomUUID().toString().substring(0, 8);
        String body = """
                {"username":"%s","password":"password123","displayName":"%s","email":"%s@example.com"}
                """.formatted(name, prefix, name);
        String json = send(HttpRequest.newBuilder(uri("/api/v1/auth/register"))
                .header("Content-Type", "application/json")
                .header("X-Forwarded-For", "198.51.100." + (int) (Math.random() * 250 + 1))
                .POST(HttpRequest.BodyPublishers.ofString(body)));
        return new User(JsonPath.read(json, "$.userId"), JsonPath.read(json, "$.token"));
    }

    public String createRoom(User owner) throws Exception {
        String json = send(HttpRequest.newBuilder(uri("/api/v1/rooms"))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + owner.token())
                .POST(HttpRequest.BodyPublishers.ofString("{\"name\":\"test room\"}")));
        return JsonPath.read(json, "$.id");
    }

    public void join(User user, String roomId) throws Exception {
        send(HttpRequest.newBuilder(uri("/api/v1/rooms/" + roomId + "/join"))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + user.token())
                .POST(HttpRequest.BodyPublishers.ofString("{}")));
    }

    public String get(String path, User user) throws Exception {
        return send(HttpRequest.newBuilder(uri(path)).header("Authorization", "Bearer " + user.token()).GET());
    }

    public String send(HttpRequest.Builder request) throws Exception {
        HttpResponse<String> response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return response.body();
    }

    public URI uri(String path) {
        return URI.create("http://localhost:" + port + path);
    }

    public StompSession connect(User user) throws Exception {
        var client = new WebSocketStompClient(new SockJsClient(List.of(new WebSocketTransport(new StandardWebSocketClient()))));
        client.setMessageConverter(new JacksonJsonMessageConverter());
        var connectHeaders = new StompHeaders();
        connectHeaders.add("Authorization", "Bearer " + user.token());
        var handshake = new WebSocketHttpHeaders();
        handshake.setOrigin("http://localhost:5173");
        return client.connectAsync("http://localhost:" + port + "/ws-chat", handshake, connectHeaders,
                        new StompSessionHandlerAdapter() {
                        })
                .get(10, TimeUnit.SECONDS);
    }

    public BlockingQueue<Map<String, Object>> subscribe(StompSession session, String destination) throws Exception {
        BlockingQueue<Map<String, Object>> queue = new LinkedBlockingQueue<>();
        session.subscribe(destination, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return Map.class;
            }

            @Override
            @SuppressWarnings("unchecked")
            public void handleFrame(StompHeaders headers, Object payload) {
                queue.add((Map<String, Object>) payload);
            }
        });
        Thread.sleep(300); // let the SUBSCRIBE frame reach the broker before we publish
        return queue;
    }

    /** The next event matching {@code filter}, skipping others; fails after 10 s. */
    public static Map<String, Object> next(BlockingQueue<Map<String, Object>> queue,
                                           Predicate<Map<String, Object>> filter) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Map<String, Object> event = queue.poll(200, TimeUnit.MILLISECONDS);
            if (event != null && filter.test(event)) return event;
        }
        throw new AssertionError("expected a matching event");
    }

    public static Predicate<Map<String, Object>> ofType(String type) {
        return e -> type.equals(e.get("type"));
    }
}
