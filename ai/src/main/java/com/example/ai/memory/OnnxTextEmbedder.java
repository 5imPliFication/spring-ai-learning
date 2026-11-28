package com.example.ai.memory;

import ai.djl.huggingface.tokenizers.Encoding;
import ai.djl.huggingface.tokenizers.HuggingFaceTokenizer;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import lombok.extern.slf4j.Slf4j;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

/**
 * all-MiniLM-L6-v2 sentence embeddings on the CPU with ONNX Runtime: tokenize, run the model, mean-pool the token
 * vectors over the attention mask, L2-normalise. Same output as sentence-transformers' version of the model.
 * <p>
 * The ~90 MB model file is downloaded once into {@code cacheDir}; the tokenizer ships inside spring-ai-transformers.
 * Thread-safe: ONNX sessions support concurrent runs, and the tokenizer is immutable.
 */
@Slf4j
public class OnnxTextEmbedder implements TextEmbedder, AutoCloseable {

    public static final int DIMENSIONS = 384;
    static final String TOKENIZER_RESOURCE = "/onnx/all-MiniLM-L6-v2/tokenizer.json";
    private static final int MAX_TOKENS = 256;

    private final OrtEnvironment env;
    private final OrtSession session;
    private final HuggingFaceTokenizer tokenizer;
    private final boolean wantsTokenTypes;

    public OnnxTextEmbedder(Path modelFile, Path tokenizerFile) throws OrtException, IOException {
        this.env = OrtEnvironment.getEnvironment();
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(Math.max(1, Math.min(2, Runtime.getRuntime().availableProcessors())));
            this.session = env.createSession(modelFile.toString(), options);
        }
        this.tokenizer = HuggingFaceTokenizer.builder()
                .optTokenizerPath(tokenizerFile)
                .optMaxLength(MAX_TOKENS)
                .optTruncation(true)
                .optPadding(false)
                .build();
        this.wantsTokenTypes = session.getInputNames().contains("token_type_ids");
    }

    /** Downloads the model if it isn't cached yet, extracts the bundled tokenizer, and loads both. */
    public static OnnxTextEmbedder load(String modelUrl, Path cacheDir) throws Exception {
        Files.createDirectories(cacheDir);
        Path model = cacheDir.resolve("all-MiniLM-L6-v2.onnx");
        if (!Files.exists(model) || Files.size(model) < 1_000_000) {
            log.info("Downloading embedding model from {} ...", modelUrl);
            Path partial = cacheDir.resolve("all-MiniLM-L6-v2.onnx.part");
            HttpClient http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL)
                    .connectTimeout(Duration.ofSeconds(20)).build();
            HttpResponse<Path> res = http.send(HttpRequest.newBuilder(URI.create(modelUrl))
                    .timeout(Duration.ofMinutes(5)).GET().build(), HttpResponse.BodyHandlers.ofFile(partial));
            if (res.statusCode() != 200 || Files.size(partial) < 1_000_000) {
                Files.deleteIfExists(partial);
                throw new IOException("Model download failed: HTTP " + res.statusCode());
            }
            Files.move(partial, model, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            log.info("Embedding model saved to {} ({} MB)", model, Files.size(model) / 1_000_000);
        }
        Path tokenizer = cacheDir.resolve("tokenizer.json");
        if (!Files.exists(tokenizer)) {
            try (InputStream in = OnnxTextEmbedder.class.getResourceAsStream(TOKENIZER_RESOURCE)) {
                if (in == null) throw new IOException("Tokenizer resource missing: " + TOKENIZER_RESOURCE);
                Files.copy(in, tokenizer, StandardCopyOption.REPLACE_EXISTING);
            }
        }
        return new OnnxTextEmbedder(model, tokenizer);
    }

    @Override
    public int dimensions() {
        return DIMENSIONS;
    }

    @Override
    public float[] embed(String text) {
        Encoding encoding = tokenizer.encode(text == null ? "" : text);
        long[] ids = encoding.getIds();
        long[] mask = encoding.getAttentionMask();
        long[] types = encoding.getTypeIds();

        Map<String, OnnxTensor> inputs = new HashMap<>();
        try {
            inputs.put("input_ids", OnnxTensor.createTensor(env, new long[][]{ids}));
            inputs.put("attention_mask", OnnxTensor.createTensor(env, new long[][]{mask}));
            if (wantsTokenTypes) inputs.put("token_type_ids", OnnxTensor.createTensor(env, new long[][]{types}));
            try (OrtSession.Result result = session.run(inputs)) {
                float[][][] hidden = (float[][][]) result.get(0).getValue(); // [1][tokens][384]
                return meanPoolAndNormalise(hidden[0], mask);
            }
        } catch (OrtException e) {
            throw new IllegalStateException("Embedding failed", e);
        } finally {
            inputs.values().forEach(OnnxTensor::close);
        }
    }

    static float[] meanPoolAndNormalise(float[][] tokens, long[] mask) {
        int dims = tokens[0].length;
        float[] pooled = new float[dims];
        int counted = 0;
        for (int t = 0; t < tokens.length; t++) {
            if (mask[t] == 0) continue;
            counted++;
            for (int d = 0; d < dims; d++) pooled[d] += tokens[t][d];
        }
        double norm = 0;
        for (int d = 0; d < dims; d++) {
            pooled[d] /= Math.max(1, counted);
            norm += pooled[d] * pooled[d];
        }
        norm = Math.sqrt(norm);
        if (norm > 0) {
            for (int d = 0; d < dims; d++) pooled[d] /= (float) norm;
        }
        return pooled;
    }

    @Override
    public void close() throws OrtException {
        session.close();
        tokenizer.close();
    }
}
