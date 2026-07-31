package com.billstream.billstream.dto;

public record LoginResponse(String token, int expiresInHours, String companyName) {
}
