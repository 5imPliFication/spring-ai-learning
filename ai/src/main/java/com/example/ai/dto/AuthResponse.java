package com.example.ai.dto;

/**
 * Body of login, register and refresh. {@code token} is the short-lived access token; the refresh token is
 * never in the body, only in the httpOnly cookie.
 */
public record AuthResponse(
    String token,
    String userId,
    String username,
    String displayName,
    String role,
    String email,
    long expiresInSeconds
) {}
