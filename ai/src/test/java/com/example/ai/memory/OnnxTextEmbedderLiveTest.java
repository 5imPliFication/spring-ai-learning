package com.example.ai.memory;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The real model. Opt-in because it downloads ~90 MB once (cached in target/onnx-cache):
 * {@code RAG_LIVE_TEST=true ./mvnw test -Dtest=OnnxTextEmbedderLiveTest}
 */
@EnabledIfEnvironmentVariable(named = "RAG_LIVE_TEST", matches = "true")
class OnnxTextEmbedderLiveTest {

    static OnnxTextEmbedder embedder;

    @BeforeAll
    static void load() throws Exception {
        embedder = OnnxTextEmbedder.load(RoomMemoryProperties.DEFAULT_MODEL_URL, Path.of("target/onnx-cache"));
    }

    @AfterAll
    static void close() throws Exception {
        embedder.close();
    }

    private static double cosine(float[] a, float[] b) {
        double dot = 0;
        for (int i = 0; i < a.length; i++) dot += a[i] * b[i];
        return dot; // both are unit vectors
    }

    @Test
    void producesUnitVectorsThatTrackMeaning() {
        float[] pizza = embedder.embed("Let's order pizza for the team dinner on Friday");
        float[] food = embedder.embed("What food should we get for Friday's dinner?");
        float[] deploy = embedder.embed("The Kubernetes deployment failed with an image pull error");

        assertThat(pizza).hasSize(384);
        assertThat(cosine(pizza, pizza)).isCloseTo(1.0, org.assertj.core.data.Offset.offset(1e-4));
        assertThat(cosine(pizza, food)).isGreaterThan(cosine(pizza, deploy) + 0.2);
        System.out.printf("similar=%.3f unrelated=%.3f%n", cosine(pizza, food), cosine(pizza, deploy));
    }

    @Test
    void handlesLongAndEmptyText() {
        assertThat(embedder.embed("word ".repeat(2000))).hasSize(384);
        assertThat(embedder.embed("")).hasSize(384);
    }
}
