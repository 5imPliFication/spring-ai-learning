package com.example.ai.config;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Arrays;

/**
 * The refresh token cookie. httpOnly (scripts can't read it), Secure, and scoped to the auth endpoints
 * so it isn't sent with every API call.
 * <p>
 * SameSite defaults to None because the frontend and API live on different sites in production
 * (separate *.up.railway.app domains); None requires Secure, which browsers also accept on http://localhost.
 * When both are served from one site, set {@code REFRESH_COOKIE_SAMESITE=Lax} (or Strict).
 */
@Component
public class RefreshCookie {

    public static final String PATH = "/api/v1/auth";

    private final String name;
    private final boolean secure;
    private final String sameSite;
    private final String domain;

    public RefreshCookie(@Value("${app.auth.refresh-cookie.name:refresh_token}") String name,
                         @Value("${app.auth.refresh-cookie.secure:true}") boolean secure,
                         @Value("${app.auth.refresh-cookie.same-site:None}") String sameSite,
                         @Value("${app.auth.refresh-cookie.domain:}") String domain) {
        this.name = name;
        this.secure = secure;
        this.sameSite = sameSite;
        this.domain = domain == null || domain.isBlank() ? null : domain;
    }

    public String name() {
        return name;
    }

    public ResponseCookie create(String rawToken, Duration maxAge) {
        return base(rawToken).maxAge(maxAge).build();
    }

    public ResponseCookie clear() {
        return base("").maxAge(0).build();
    }

    public String read(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        return Arrays.stream(cookies)
                .filter(c -> name.equals(c.getName()))
                .map(Cookie::getValue)
                .filter(v -> v != null && !v.isBlank())
                .findFirst()
                .orElse(null);
    }

    private ResponseCookie.ResponseCookieBuilder base(String value) {
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite(sameSite)
                .path(PATH);
        if (domain != null) builder.domain(domain);
        return builder;
    }
}
