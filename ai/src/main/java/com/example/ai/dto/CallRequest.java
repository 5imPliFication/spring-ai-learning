package com.example.ai.dto;

/** Body of {@code /app/call/{roomId}/join|leave|mute}: the tab's random id, and for mute the new state. */
public record CallRequest(String clientId, Boolean muted) {
}
