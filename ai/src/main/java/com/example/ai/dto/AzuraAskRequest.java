package com.example.ai.dto;

/** Body of {@code /app/call/{roomId}/azura/ask} ({@code question}) and {@code .../azura/listening} ({@code listening}). */
public record AzuraAskRequest(String question, Boolean listening) {
}
