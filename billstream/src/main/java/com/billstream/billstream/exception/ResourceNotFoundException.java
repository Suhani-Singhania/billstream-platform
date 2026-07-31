package com.billstream.billstream.exception;

// Thrown when a requested resource doesn't exist, or doesn't belong to the caller's tenant.
// Mapped to HTTP 404 by GlobalExceptionHandler.
public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String message) {
        super(message);
    }
}
