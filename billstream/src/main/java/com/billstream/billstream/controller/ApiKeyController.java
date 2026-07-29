package com.billstream.billstream.controller;

import com.billstream.billstream.dto.ApiKeyResponse;
import com.billstream.billstream.dto.CreateApiKeyRequest;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.User;
import com.billstream.billstream.repositories.UserRepository;
import com.billstream.billstream.service.ApiKeyService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/apikeys")
public class ApiKeyController {

    @Autowired
    private ApiKeyService apiKeyService;

    @Autowired
    private UserRepository userRepository;

    private User currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return userRepository.findByUsername(auth.getName())
                .orElseThrow(() -> new RuntimeException("Authenticated user context missing"));
    }

    // 1. List every key (active + revoked) scoped strictly to the caller's tenant
    @GetMapping
    public ResponseEntity<List<ApiKeyResponse>> listKeys() {
        Long tenantId = currentUser().getTenant().getId();
        List<ApiKeyResponse> keys = apiKeyService.listForTenant(tenantId).stream()
                .map(ApiKeyResponse::new)
                .collect(Collectors.toList());
        return ResponseEntity.ok(keys);
    }

    // 2. Generate a new key for the caller's tenant; plaintext value only ever appears in this response
    @PostMapping
    public ResponseEntity<ApiKeyResponse> createKey(@Valid @RequestBody CreateApiKeyRequest request) {
        User user = currentUser();
        ApiKey created = apiKeyService.createKey(user.getTenant(), request.getName());
        return ResponseEntity.ok(new ApiKeyResponse(created));
    }

    // 3. Revoke (soft-delete) a key, enforcing tenant isolation so a key can't be revoked cross-tenant
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiKeyResponse> revokeKey(@PathVariable Long id) {
        Long tenantId = currentUser().getTenant().getId();
        return ResponseEntity.ok(new ApiKeyResponse(apiKeyService.revoke(tenantId, id)));
    }
}
