package com.example.ai.config;

import com.example.ai.services.RateLimitService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * Limits login/register attempts (strictly) and token refreshes (loosely) per client IP.
 * <p>
 * Deliberately not a {@code @Component}: Spring Boot would also register it as a plain servlet filter.
 * It is wired into the security chain from {@link SecurityConfig} only.
 * Client IPs come from {@code getRemoteAddr()}, which reflects {@code X-Forwarded-For}
 * because {@code server.forward-headers-strategy=framework} is set.
 */
public class AuthRateLimitFilter extends OncePerRequestFilter {

    private static final Set<String> CREDENTIAL_PATHS = Set.of("/api/v1/auth/login", "/api/v1/auth/register");
    private static final String REFRESH_PATH = "/api/v1/auth/refresh";

    private final RateLimitService rateLimitService;

    public AuthRateLimitFilter(RateLimitService rateLimitService) {
        this.rateLimitService = rateLimitService;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !"POST".equalsIgnoreCase(request.getMethod())
                || !(CREDENTIAL_PATHS.contains(request.getRequestURI()) || REFRESH_PATH.equals(request.getRequestURI()));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        RateLimitService.Decision decision = REFRESH_PATH.equals(request.getRequestURI())
                ? rateLimitService.tryConsumeRefresh(request.getRemoteAddr())
                : rateLimitService.tryConsumeAuth(request.getRemoteAddr());
        if (decision.allowed()) {
            chain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", String.valueOf(decision.retryAfterSeconds()));
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"message\":\"Too many attempts. Try again in "
                + decision.retryAfterSeconds() + " seconds.\"}");
    }
}
