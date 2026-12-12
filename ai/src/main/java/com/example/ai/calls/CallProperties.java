package com.example.ai.calls;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

/**
 * {@code app.calls.*}: voice calls.
 *
 * @param maxParticipants calls are a full mesh (everyone sends audio to everyone), which stops scaling past ~6
 * @param stunUrls        public STUN servers; enough when both sides can reach each other directly
 * @param turnUrls        TURN relays (coturn) for users behind strict NAT; empty = no relay
 * @param turnSecret      coturn's {@code static-auth-secret}; credentials are derived from it per user
 * @param turnTtl         how long a handed-out TURN credential stays valid
 */
@ConfigurationProperties("app.calls")
public record CallProperties(
        Integer maxParticipants,
        List<String> stunUrls,
        List<String> turnUrls,
        String turnSecret,
        Duration turnTtl
) {
    public CallProperties {
        maxParticipants = maxParticipants == null ? 6 : maxParticipants;
        stunUrls = stunUrls == null ? List.of("stun:stun.l.google.com:19302") : stunUrls.stream().filter(s -> !s.isBlank()).toList();
        turnUrls = turnUrls == null ? List.of() : turnUrls.stream().filter(s -> !s.isBlank()).toList();
        turnSecret = turnSecret == null ? "" : turnSecret;
        turnTtl = turnTtl == null ? Duration.ofHours(6) : turnTtl;
    }

    public boolean turnEnabled() {
        return !turnUrls.isEmpty() && !turnSecret.isBlank();
    }
}
