package com.billstream.billstream.exception;

// Thrown when a caller exceeds a rate limit (e.g. too many login attempts). Mapped to HTTP 429.
public class RateLimitExceededException extends RuntimeException {
    public RateLimitExceededException(String message) {
        super(message);
    }
}
