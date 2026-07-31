package com.billstream.billstream.exception;

// Thrown when a request is well-formed but can't be fulfilled given the current state of the resource
// (e.g. generating an invoice for a tenant with no active API key). Mapped to HTTP 409.
public class ConflictException extends RuntimeException {
    public ConflictException(String message) {
        super(message);
    }
}
