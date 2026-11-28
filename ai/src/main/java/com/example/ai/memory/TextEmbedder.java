package com.example.ai.memory;

/** Turns text into a fixed-size vector whose cosine similarity tracks meaning. */
public interface TextEmbedder {

    /** Vector length; must match the {@code vector(N)} column. */
    int dimensions();

    float[] embed(String text);
}
