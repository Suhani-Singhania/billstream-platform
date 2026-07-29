package com.billstream.billstream.dto;

import com.billstream.billstream.models.ApiKey;

import java.time.LocalDateTime;

public class ApiKeyResponse {

    private final Long id;
    private final String apiKey;
    private final String name;
    private final boolean active;
    private final LocalDateTime createdAt;

    public ApiKeyResponse(ApiKey source) {
        this.id = source.getId();
        this.apiKey = source.getApiKey();
        this.name = source.getName();
        this.active = source.isActive();
        this.createdAt = source.getCreatedAt();
    }

    public Long getId() { return id; }
    public String getApiKey() { return apiKey; }
    public String getName() { return name; }
    public boolean isActive() { return active; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
