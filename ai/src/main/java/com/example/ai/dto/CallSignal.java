package com.example.ai.dto;

import java.util.Map;

/**
 * WebRTC setup between two people in the same call: {@code kind} is {@code offer}, {@code answer} or {@code ice},
 * and {@code data} is the browser's session description or connection candidate, passed through untouched.
 * Inbound, {@code to} names the recipient; outbound (to {@code /user/queue/call-signal}), {@code from} names the sender.
 */
public record CallSignal(String roomId, String from, String to, String kind, Map<String, Object> data) {

    public static final String QUEUE = "/queue/call-signal";
}
