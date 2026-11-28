package com.example.ai.services;

import com.example.ai.entity.RefreshToken;
import com.example.ai.exception.InvalidRefreshTokenException;
import com.example.ai.exception.InvalidRefreshTokenException.Reason;
import com.example.ai.repository.RefreshTokenRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Opaque, rotating refresh tokens.
 * <ul>
 *   <li>The raw token is 256 random bits, given to the browser in an httpOnly cookie; the database stores only
 *       its SHA-256 hash, so a database leak does not leak usable tokens.</li>
 *   <li>Each refresh marks the presented token rotated and issues a successor in the same family.</li>
 *   <li>Presenting a rotated token again means someone kept a copy: the whole family is revoked (reuse detection).
 *       The exception is a short grace window, because two tabs refreshing at the same moment legitimately send
 *       the same cookie twice.</li>
 * </ul>
 */
@Slf4j
@Service
public class RefreshTokenService {

    public record Issued(String rawToken, String userId, Instant expiresAt) {
    }

    private static final SecureRandom RANDOM = new SecureRandom();

    private final RefreshTokenRepository repository;
    private final Duration ttl;
    private final Duration reuseGrace;
    private final Clock clock;
    private final MeterRegistry meters;

    @Autowired
    public RefreshTokenService(RefreshTokenRepository repository,
                               MeterRegistry meters,
                               @Value("${app.auth.refresh-token.ttl:30d}") Duration ttl,
                               @Value("${app.auth.refresh-token.reuse-grace:30s}") Duration reuseGrace) {
        this(repository, meters, ttl, reuseGrace, Clock.systemUTC());
    }

    RefreshTokenService(RefreshTokenRepository repository, MeterRegistry meters, Duration ttl, Duration reuseGrace,
                        Clock clock) {
        this.repository = repository;
        this.meters = meters;
        this.ttl = ttl;
        this.reuseGrace = reuseGrace;
        this.clock = clock;
    }

    /** {@code auth.refresh} counter by outcome: issued, rotated, grace, reused, expired, revoked, unknown, ... */
    private void record(String outcome) {
        Counter.builder("auth.refresh").description("Refresh token operations by outcome")
                .tag("outcome", outcome).register(meters).increment();
    }

    public Duration ttl() {
        return ttl;
    }

    /** A new session (login or register): a new family. */
    @Transactional
    public Issued issue(String userId, String userAgent) {
        Issued issued = create(userId, UUID.randomUUID().toString(), userAgent);
        record("issued");
        return issued;
    }

    /**
     * Swaps a refresh token for its successor.
     * Reuse is detected and acted on in its own transaction, so the revocation sticks even though we then throw.
     */
    @Transactional(noRollbackFor = InvalidRefreshTokenException.class)
    public Issued rotate(String rawToken, String userAgent) {
        if (rawToken == null || rawToken.isBlank()) throw reject(Reason.MISSING);
        RefreshToken token = repository.findForUpdate(hash(rawToken)).orElseThrow(() -> reject(Reason.UNKNOWN));
        Instant now = clock.instant();

        if (token.getRevokedAt() != null) throw reject(Reason.REVOKED);
        if (!token.getExpiresAt().isAfter(now)) throw reject(Reason.EXPIRED);

        if (token.getRotatedAt() != null) {
            if (Duration.between(token.getRotatedAt(), now).compareTo(reuseGrace) <= 0) {
                // A concurrent refresh from another tab of the same browser: give it its own successor.
                record("grace");
                return create(token.getUserId(), token.getFamilyId(), userAgent);
            }
            int revoked = repository.revokeFamily(token.getFamilyId(), now);
            log.warn("Refresh token reuse detected for user {} (family {}); revoked {} tokens",
                    token.getUserId(), token.getFamilyId(), revoked);
            throw reject(Reason.REUSED);
        }

        token.setRotatedAt(now);
        repository.save(token);
        record("rotated");
        return create(token.getUserId(), token.getFamilyId(), userAgent);
    }

    /** Logout: ends this browser's session (the token's whole family). Unknown tokens are ignored. */
    @Transactional
    public void revokeSession(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) return;
        repository.findByTokenHash(hash(rawToken))
                .ifPresent(t -> repository.revokeFamily(t.getFamilyId(), clock.instant()));
        record("logout");
    }

    /** "Log out everywhere", account deletion, admin removal. */
    @Transactional
    public int revokeAll(String userId) {
        record("logout_all");
        return repository.revokeAllForUser(userId, clock.instant());
    }

    /** Expired tokens are useless; revoked ones are kept a week so reuse can still be recognised and logged. */
    @Scheduled(cron = "${app.auth.refresh-token.cleanup-cron:0 30 3 * * *}")
    @Transactional
    public void deleteStale() {
        Instant now = clock.instant();
        int deleted = repository.deleteStale(now.minus(Duration.ofDays(1)), now.minus(Duration.ofDays(7)));
        if (deleted > 0) log.info("Deleted {} stale refresh tokens", deleted);
    }

    private Issued create(String userId, String familyId, String userAgent) {
        String raw = newRawToken();
        Instant expiresAt = clock.instant().plus(ttl);
        repository.save(RefreshToken.builder()
                .userId(userId)
                .familyId(familyId)
                .tokenHash(hash(raw))
                .createdAt(clock.instant())
                .expiresAt(expiresAt)
                .userAgent(truncate(userAgent))
                .build());
        return new Issued(raw, userId, expiresAt);
    }

    private InvalidRefreshTokenException reject(Reason reason) {
        record(reason.name().toLowerCase());
        return new InvalidRefreshTokenException(reason);
    }

    static String newRawToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String hash(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String truncate(String userAgent) {
        if (userAgent == null) return null;
        return userAgent.length() <= 255 ? userAgent : userAgent.substring(0, 255);
    }
}
