package com.billstream.billstream.service;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.repositories.ApiKeyRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

@Service
public class ApiKeyService {

    @Autowired
    private ApiKeyRepository apiKeyRepository;

    private static final SecureRandom secureRandom = new SecureRandom();
    private static final Base64.Encoder base64Encoder = Base64.getUrlEncoder().withoutPadding();

    public String generateApiKeyString() {
        byte[] randomBytes = new byte[24];
        secureRandom.nextBytes(randomBytes);
        return "bs_" + base64Encoder.encodeToString(randomBytes);
    }

    public Optional<ApiKey> validateApiKey(String apiKeyString) {
        return apiKeyRepository.findByApiKey(apiKeyString)
                .filter(ApiKey::isActive);
    }

    // List every key (active + revoked) belonging to a tenant, for the API Keys management page
    public List<ApiKey> listForTenant(Long tenantId) {
        return apiKeyRepository.findByTenantIdOrderByCreatedAtDesc(tenantId);
    }

    // Create and persist a new key for the given tenant; the plaintext value is only ever returned here
    public ApiKey createKey(Tenant tenant, String name) {
        ApiKey apiKey = new ApiKey();
        apiKey.setApiKey(generateApiKeyString());
        apiKey.setName(name);
        apiKey.setActive(true);
        apiKey.setTenant(tenant);
        return apiKeyRepository.save(apiKey);
    }

    // Soft-revoke a key, scoped to its owning tenant so one tenant can't revoke another's key
    public ApiKey revoke(Long tenantId, Long keyId) {
        ApiKey apiKey = apiKeyRepository.findByIdAndTenantId(keyId, tenantId)
                .orElseThrow(() -> new RuntimeException("API key not found for this tenant"));
        apiKey.setActive(false);
        return apiKeyRepository.save(apiKey);
    }
}