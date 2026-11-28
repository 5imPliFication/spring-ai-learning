package com.example.ai.controller;

import com.example.ai.config.AllowedOrigins;
import com.example.ai.config.RefreshCookie;
import com.example.ai.dto.AuthResponse;
import com.example.ai.dto.LoginRequest;
import com.example.ai.dto.RegisterRequest;
import com.example.ai.entity.User;
import com.example.ai.exception.InvalidRefreshTokenException;
import com.example.ai.services.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    /**
     * Required on the cookie-authenticated endpoints. A cross-site form or image can't set custom headers, and a
     * cross-site fetch that does triggers a CORS preflight that only our own origins pass: together with the
     * Origin check this stops other sites from driving refresh or logout with the user's cookie (CSRF).
     */
    static final String CSRF_HEADER = "X-Requested-With";

    private final AuthService authService;
    private final RefreshCookie refreshCookie;
    private final AllowedOrigins allowedOrigins;

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request,
                                                 HttpServletRequest http) {
        return withSession(authService.register(request, userAgent(http)));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        return withSession(authService.login(request, userAgent(http)));
    }

    /** New access token for the refresh cookie, which is rotated in the same response. */
    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(HttpServletRequest http) {
        ResponseEntity<Map<String, String>> rejected = rejectCrossSite(http);
        if (rejected != null) return rejected;
        try {
            return withSession(authService.refresh(refreshCookie.read(http), userAgent(http)));
        } catch (InvalidRefreshTokenException e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.SET_COOKIE, refreshCookie.clear().toString())
                    .body(Map.of("message", e.getMessage(), "reason", e.reason().name()));
        }
    }

    /** Ends this browser's session. Idempotent, and works with an expired access token. */
    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest http) {
        ResponseEntity<Map<String, String>> rejected = rejectCrossSite(http);
        if (rejected != null) return rejected;
        authService.logout(refreshCookie.read(http));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, refreshCookie.clear().toString()).build();
    }

    /** Ends every session of the signed-in user, on all devices. Needs a valid access token. */
    @PostMapping("/logout-all")
    public ResponseEntity<?> logoutAll(@AuthenticationPrincipal User user, HttpServletRequest http) {
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Sign in first"));
        }
        ResponseEntity<Map<String, String>> rejected = rejectCrossSite(http);
        if (rejected != null) return rejected;
        int revoked = authService.logoutEverywhere(user.getId());
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie.clear().toString())
                .body(Map.of("revokedSessions", revoked));
    }

    private ResponseEntity<AuthResponse> withSession(AuthService.Session session) {
        Duration maxAge = Duration.between(Instant.now(), session.refreshToken().expiresAt());
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshCookie.create(session.refreshToken().rawToken(), maxAge).toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(session.body());
    }

    private ResponseEntity<Map<String, String>> rejectCrossSite(HttpServletRequest http) {
        String origin = http.getHeader(HttpHeaders.ORIGIN);
        boolean foreignOrigin = origin != null && !allowedOrigins.allows(origin);
        if (foreignOrigin || http.getHeader(CSRF_HEADER) == null) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Cross-site request rejected"));
        }
        return null;
    }

    private static String userAgent(HttpServletRequest http) {
        return http.getHeader(HttpHeaders.USER_AGENT);
    }
}
