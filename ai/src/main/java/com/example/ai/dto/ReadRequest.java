package com.example.ai.dto;

/** Client to server over STOMP {@code /app/read/{roomId}}: "I have seen everything up to this message". */
public record ReadRequest(Long messageId) {
}
