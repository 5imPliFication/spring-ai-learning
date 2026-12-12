package com.example.ai.dto;

/** One person in a voice call, as clients see them. */
public record CallParticipant(String userId, String displayName, boolean muted) {
}
