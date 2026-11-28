package com.example.ai.support;

import com.example.ai.memory.TextEmbedder;

import java.util.Locale;

/**
 * Deterministic stand-in for the ONNX model: a hashed bag of words, normalised. Texts sharing words get high cosine
 * similarity, unrelated texts get ~0, which is all the retrieval tests need, with no 90 MB download.
 */
public class FakeTextEmbedder implements TextEmbedder {

    @Override
    public int dimensions() {
        return 384;
    }

    @Override
    public float[] embed(String text) {
        float[] v = new float[384];
        for (String word : text.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")) {
            if (word.length() < 3) continue; // ignore "a", "is", "@ai"-style noise
            v[Math.floorMod(word.hashCode(), 384)] += 1;
        }
        double norm = 0;
        for (float x : v) norm += x * x;
        norm = Math.sqrt(norm);
        if (norm > 0) for (int i = 0; i < v.length; i++) v[i] /= (float) norm;
        return v;
    }
}
