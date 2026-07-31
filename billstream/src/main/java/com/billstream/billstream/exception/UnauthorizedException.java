package com.billstream.billstream.exception;

// Thrown when the caller's credentials/session are structurally valid but no longer resolve to a real
// account (e.g. a JWT for a user that was since deleted). Mapped to HTTP 401 by GlobalExceptionHandler.
public class UnauthorizedException extends RuntimeException {
    public UnauthorizedException(String message) {
        super(message);
    }
}
