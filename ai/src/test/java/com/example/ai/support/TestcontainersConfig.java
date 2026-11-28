package com.example.ai.support;

import com.example.ai.memory.TextEmbedder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * One Postgres container shared by every integration test (Spring caches the context, so it starts once).
 * Flyway runs all migrations against it, which also checks them against {@code ddl-auto: validate}.
 * The image includes pgvector, so long-term memory is on in tests, with {@link FakeTextEmbedder} as the model.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfig {

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer(DockerImageName.parse("pgvector/pgvector:pg16").asCompatibleSubstituteFor("postgres"));
    }

    @Bean
    TextEmbedder fakeTextEmbedder() {
        return new FakeTextEmbedder();
    }
}
