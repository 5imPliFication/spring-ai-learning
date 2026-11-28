package com.example.ai.memory;

import com.example.ai.entity.RoomMessage;
import com.example.ai.services.AzuraReplyService;
import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Long-term room memory: messages are embedded in the background and stored in pgvector; when the AI is asked
 * something, the most similar older messages of that same room are recalled and added to its prompt.
 * <p>
 * Everything degrades to "off" instead of failing: no pgvector, no model download, or {@code RAG_ENABLED=false}
 * means one warning in the log and the AI working exactly as before. Chat never waits on embedding.
 */
@Slf4j
@Service
@EnableConfigurationProperties(RoomMemoryProperties.class)
public class RoomMemoryService implements RoomMemory {

    private final JdbcTemplate jdbc;
    private final RoomMemoryProperties props;
    private final ObjectProvider<TextEmbedder> embedderOverride;
    private final ThreadPoolExecutor executor;
    private final AtomicBoolean backfillRunning = new AtomicBoolean();
    private final AtomicLong backlog = new AtomicLong();
    private final Timer embedTimer;
    private final Timer recallTimer;
    private final DistributionSummary recallHits;

    private volatile boolean schemaReady;
    private volatile TextEmbedder embedder;

    public RoomMemoryService(JdbcTemplate jdbc, RoomMemoryProperties props,
                             ObjectProvider<TextEmbedder> embedderOverride, MeterRegistry meters) {
        this.jdbc = jdbc;
        this.props = props;
        this.embedderOverride = embedderOverride;
        // One worker: embedding is CPU-bound and the AI pool shouldn't compete with it. When the queue is full,
        // new messages are skipped here and picked up later by the backfill.
        this.executor = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(props.queueCapacity()), r -> {
                    Thread t = new Thread(r, "room-memory");
                    t.setDaemon(true);
                    return t;
                }, new ThreadPoolExecutor.DiscardPolicy());
        this.embedTimer = Timer.builder("rag.embedding.duration").description("Time to embed one message")
                .publishPercentiles(0.5, 0.95).register(meters);
        this.recallTimer = Timer.builder("rag.retrieval.duration").description("Time to recall memories for a prompt")
                .publishPercentiles(0.5, 0.95).register(meters);
        this.recallHits = DistributionSummary.builder("rag.retrieval.hits")
                .description("Memories added to a prompt").register(meters);
        Gauge.builder("rag.embedding.backlog", backlog, AtomicLong::get)
                .description("Messages waiting to be embedded (as of the last backfill)").register(meters);
        Gauge.builder("rag.embedding.queue", executor, e -> e.getQueue().size())
                .description("New messages queued for embedding").register(meters);
        Gauge.builder("rag.ready", this, s -> s.isReady() ? 1 : 0)
                .description("1 when long-term memory is on").register(meters);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (!props.enabled()) {
            log.info("Long-term memory is disabled (RAG_ENABLED=false)");
            return;
        }
        schemaReady = ensureSchema();
        if (schemaReady) executor.execute(this::loadEmbedder);
    }

    public boolean isReady() {
        return schemaReady && embedder != null;
    }

    /** Creates the vector table if pgvector is available. Returns whether memory can be used. */
    boolean ensureSchema() {
        try {
            Integer available = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_available_extensions WHERE name = 'vector'", Integer.class);
            if (available == null || available == 0) {
                log.warn("Long-term memory is off: the pgvector extension isn't available on this Postgres");
                return false;
            }
            String script = new ClassPathResource("db/optional/room-memory.sql").getContentAsString(StandardCharsets.UTF_8);
            for (String statement : splitStatements(script)) jdbc.execute(statement);
            return true;
        } catch (Exception e) {
            log.warn("Long-term memory is off: could not set up pgvector ({})", e.getMessage());
            return false;
        }
    }

    static List<String> splitStatements(String script) {
        StringBuilder sql = new StringBuilder();
        for (String line : script.split("\n")) {
            if (!line.trim().startsWith("--")) sql.append(line).append('\n');
        }
        return Arrays.stream(sql.toString().split(";")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private void loadEmbedder() {
        try {
            TextEmbedder chosen = embedderOverride.getIfAvailable();
            if (chosen == null) chosen = OnnxTextEmbedder.load(props.modelUrl(), Path.of(props.cacheDir()));
            embedder = chosen;
            log.info("Long-term memory is on ({}-dimensional embeddings)", chosen.dimensions());
        } catch (Throwable e) {
            log.warn("Long-term memory is off: the embedding model could not be loaded ({})", e.toString());
        }
    }

    /** Called after a chat message is saved. Returns immediately; embedding happens on the memory thread. */
    public void onMessageSaved(RoomMessage message) {
        if (!isReady() || !isWorthRemembering(message)) return;
        Long id = message.getId();
        String roomId = message.getRoomId();
        String content = message.getContent();
        executor.execute(() -> store(id, roomId, content));
    }

    boolean isWorthRemembering(RoomMessage m) {
        if (m.getId() == null || m.getContent() == null || m.getDeletedAt() != null) return false;
        if (AzuraReplyService.AI_SENDER_ID.equals(m.getSenderId())) return false; // the AI's own words aren't memory
        String type = m.getMessageType() == null ? "TEXT" : m.getMessageType();
        return "TEXT".equalsIgnoreCase(type) && m.getContent().trim().length() >= props.minChars();
    }

    private void store(Long messageId, String roomId, String content) {
        try {
            float[] vector = embedTimer.record(() -> embedder.embed(content));
            jdbc.update("INSERT INTO message_embeddings (message_id, room_id, embedding) VALUES (?, ?, ?::vector) "
                    + "ON CONFLICT (message_id) DO NOTHING", messageId, roomId, toLiteral(vector));
        } catch (Exception e) {
            // The message may have been deleted meanwhile (FK violation) or the DB is briefly unavailable;
            // the backfill retries whatever is still missing.
            log.debug("Could not embed message {}: {}", messageId, e.getMessage());
        }
    }

    /** Embeds messages that were saved before memory was on, or skipped while the queue was full. */
    @Scheduled(fixedDelayString = "${app.rag.backfill-interval:30s}", initialDelayString = "${app.rag.backfill-interval:30s}")
    public void backfill() {
        if (!isReady() || !backfillRunning.compareAndSet(false, true)) return;
        executor.execute(() -> {
            try {
                backfillBatch();
            } finally {
                backfillRunning.set(false);
            }
        });
    }

    int backfillBatch() {
        String eligible = """
                FROM room_messages m
                LEFT JOIN message_embeddings e ON e.message_id = m.id
                WHERE e.message_id IS NULL AND m.deleted_at IS NULL AND m.sender_id <> ?
                  AND COALESCE(m.message_type, 'TEXT') = 'TEXT' AND char_length(btrim(m.content)) >= ?
                """;
        List<Map<String, Object>> batch = jdbc.queryForList(
                "SELECT m.id, m.room_id, m.content " + eligible + " ORDER BY m.id DESC LIMIT ?",
                AzuraReplyService.AI_SENDER_ID, props.minChars(), props.backfillBatchSize());
        for (Map<String, Object> row : batch) {
            store(((Number) row.get("id")).longValue(), (String) row.get("room_id"), (String) row.get("content"));
        }
        Long remaining = jdbc.queryForObject("SELECT count(*) " + eligible, Long.class,
                AzuraReplyService.AI_SENDER_ID, props.minChars());
        backlog.set(remaining == null ? 0 : remaining);
        if (!batch.isEmpty()) log.debug("Backfilled {} message embeddings, {} remaining", batch.size(), remaining);
        return batch.size();
    }

    @Override
    public List<Recalled> recall(String roomId, String query, Long beforeMessageId, int limit) {
        if (!isReady() || roomId == null || query == null || query.isBlank() || limit <= 0) return List.of();
        return recallTimer.record(() -> {
            try {
                String vector = toLiteral(embedder.embed(query));
                // Same room only, never deleted messages, and only messages older than the recent context.
                List<Recalled> hits = jdbc.query("""
                                SELECT m.id, m.sender_id, m.content, m.created_at,
                                       1 - (e.embedding <=> ?::vector) AS similarity
                                FROM message_embeddings e
                                JOIN room_messages m ON m.id = e.message_id
                                WHERE e.room_id = ? AND m.room_id = ? AND m.deleted_at IS NULL AND m.id < ?
                                ORDER BY e.embedding <=> ?::vector
                                LIMIT ?
                                """,
                        (rs, i) -> new Recalled(rs.getLong("id"), rs.getString("sender_id"), rs.getString("content"),
                                toInstant(rs.getTimestamp("created_at")), rs.getDouble("similarity")),
                        vector, roomId, roomId, beforeMessageId == null ? Long.MAX_VALUE : beforeMessageId,
                        vector, limit);
                List<Recalled> relevant = new ArrayList<>(hits.stream()
                        .filter(h -> h.similarity() >= props.minSimilarity()).toList());
                relevant.sort(Comparator.comparing(Recalled::messageId));
                recallHits.record(relevant.size());
                return relevant;
            } catch (Exception e) {
                log.warn("Memory recall failed for room {}: {}", roomId, e.getMessage());
                return List.<Recalled>of();
            }
        });
    }

    public int topK() {
        return props.topK();
    }

    static String toLiteral(float[] vector) {
        StringBuilder sb = new StringBuilder(vector.length * 10).append('[');
        for (int i = 0; i < vector.length; i++) {
            if (i > 0) sb.append(',');
            sb.append(vector[i]);
        }
        return sb.append(']').toString();
    }

    private static java.time.Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
