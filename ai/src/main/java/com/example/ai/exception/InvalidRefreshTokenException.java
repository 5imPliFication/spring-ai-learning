package com.example.ai.exception;

/** The refresh cookie is missing, unknown, expired, revoked or was reused; the client must log in again. */
public class InvalidRefreshTokenException extends RuntimeException {

    public enum Reason { MISSING, UNKNOWN, EXPIRED, REVOKED, REUSED, USER_GONE }

    private final Reason reason;

    public InvalidRefreshTokenException(Reason reason) {
        super("Your session has ended. Please sign in again.");
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
