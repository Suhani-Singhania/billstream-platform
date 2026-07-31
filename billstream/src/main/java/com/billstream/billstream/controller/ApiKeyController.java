package com.billstream.billstream.controller;

import com.billstream.billstream.dto.ApiKeyResponse;
import com.billstream.billstream.dto.CreateApiKeyRequest;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.security.UserPrincipal;
import com.billstream.billstream.service.ApiKeyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/apikeys")
public class ApiKeyController {

    private final ApiKeyService apiKeyService;

    public ApiKeyController(ApiKeyService apiKeyService) {
        this.apiKeyService = apiKeyService;
    }

    // 1. List every key (active + revoked) scoped strictly to the caller's tenant
    @GetMapping
    public ResponseEntity<List<ApiKeyResponse>> listKeys(@AuthenticationPrincipal UserPrincipal principal) {
        List<ApiKeyResponse> keys = apiKeyService.listForTenant(principal.tenantId()).stream()
                .map(ApiKeyResponse::new)
                .collect(Collectors.toList());
        return ResponseEntity.ok(keys);
    }

    // 2. Generate a new key for the caller's tenant; plaintext value only ever appears in this response
    @PostMapping
    public ResponseEntity<ApiKeyResponse> createKey(@AuthenticationPrincipal UserPrincipal principal,
                                                      @Valid @RequestBody CreateApiKeyRequest request) {
        ApiKey created = apiKeyService.createKey(principal.tenantId(), request.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(new ApiKeyResponse(created));
    }

    // 3. Revoke (soft-delete) a key, enforcing tenant isolation so a key can't be revoked cross-tenant
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiKeyResponse> revokeKey(@AuthenticationPrincipal UserPrincipal principal,
                                                      @PathVariable Long id) {
        return ResponseEntity.ok(new ApiKeyResponse(apiKeyService.revoke(principal.tenantId(), id)));
    }
}
