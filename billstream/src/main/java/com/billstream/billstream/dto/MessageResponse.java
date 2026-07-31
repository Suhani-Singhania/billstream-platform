package com.billstream.billstream.dto;

// Generic {"message": "..."} envelope for endpoints with no meaningful resource to return
// (e.g. logout), kept typed instead of an ad-hoc Map.of(...) at each call site.
public record MessageResponse(String message) {
}
