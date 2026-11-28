package com.example.ai.memory;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/** {@code app.rag.*}: long-term memory settings. */
@ConfigurationProperties("app.rag")
public record RoomMemoryProperties(
        Boolean enabled,
        String modelUrl,
        String cacheDir,
        Integer topK,
        Double minSimilarity,
        Integer minChars,
        Integer backfillBatchSize,
        Duration backfillInterval,
        Integer queueCapacity
) {
    public static final String DEFAULT_MODEL_URL = "https://media.githubusercontent.com/media/spring-projects/spring-ai/"
            + "refs/heads/main/models/spring-ai-transformers/src/main/resources/onnx/all-MiniLM-L6-v2/model.onnx";

    public RoomMemoryProperties {
        enabled = enabled == null || enabled;
        modelUrl = modelUrl == null || modelUrl.isBlank() ? DEFAULT_MODEL_URL : modelUrl;
        cacheDir = cacheDir == null || cacheDir.isBlank()
                ? System.getProperty("java.io.tmpdir") + "/azura-onnx" : cacheDir;
        topK = topK == null ? 5 : topK;
        minSimilarity = minSimilarity == null ? 0.35 : minSimilarity;
        minChars = minChars == null ? 12 : minChars;
        backfillBatchSize = backfillBatchSize == null ? 50 : backfillBatchSize;
        backfillInterval = backfillInterval == null ? Duration.ofSeconds(30) : backfillInterval;
        queueCapacity = queueCapacity == null ? 500 : queueCapacity;
    }
}
