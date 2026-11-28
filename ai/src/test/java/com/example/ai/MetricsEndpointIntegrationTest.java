package com.example.ai;

import com.example.ai.support.StompTestClient;
import com.example.ai.support.TestcontainersConfig;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalManagementPort;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.assertj.core.api.Assertions.assertThat;

/** Prometheus metrics: only on the management port, only with the scrape token, and with our custom meters. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import(TestcontainersConfig.class)
class MetricsEndpointIntegrationTest {

    @LocalServerPort
    int port;

    @LocalManagementPort
    int managementPort;

    private final HttpClient http = HttpClient.newHttpClient();

    private HttpResponse<String> get(int onPort, String path, String bearer) throws Exception {
        HttpRequest.Builder req = HttpRequest.newBuilder(URI.create("http://localhost:" + onPort + path)).GET();
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
        return http.send(req.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void scrapeNeedsTheToken() throws Exception {
        assertThat(get(managementPort, "/actuator/prometheus", null).statusCode()).isEqualTo(401);
        assertThat(get(managementPort, "/actuator/prometheus", "wrong").statusCode()).isEqualTo(401);
        assertThat(get(managementPort, "/actuator/prometheus", "test-metrics-token").statusCode()).isEqualTo(200);
    }

    @Test
    void exposesAppMetricsWithCommonTags() throws Exception {
        // Make sure some app-specific meters have samples.
        new StompTestClient(port).register("metrics");

        String body = get(managementPort, "/actuator/prometheus", "test-metrics-token").body();

        assertThat(body)
                .contains("application=\"azura\"")
                .contains("http_server_requests_seconds_bucket")
                .contains("auth_refresh_total{")
                .contains("ai_executor_queued")
                .contains("presence_online")
                .contains("ws_sessions")
                .contains("rag_ready")
                .contains("jvm_memory_used_bytes")
                .contains("hikaricp_connections_active");
    }

    @Test
    void notServedOnThePublicPort() throws Exception {
        assertThat(managementPort).isNotEqualTo(port);
        HttpResponse<String> res = get(port, "/actuator/prometheus", "test-metrics-token");
        assertThat(res.statusCode()).as("no handler here; even with the token it's refused").isIn(403, 404);
        assertThat(res.body()).doesNotContain("jvm_memory_used_bytes");
    }

    @Test
    void healthProbesStayOnThePublicPortForPlatformChecks() throws Exception {
        assertThat(get(port, "/livez", null).statusCode()).isEqualTo(200);
        assertThat(get(port, "/readyz", null).statusCode()).isEqualTo(200);
        assertThat(get(managementPort, "/actuator/health", null).statusCode()).isEqualTo(200);
    }
}
