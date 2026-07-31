package com.billstream.billstream.service;

import com.billstream.billstream.exception.ResourceNotFoundException;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.TenantRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

@Service
public class ApiKeyService {

    private static final Logger logger = LoggerFactory.getLogger(ApiKeyService.class);

    private final ApiKeyRepository apiKeyRepository;
    private final TenantRepository tenantRepository;

    private static final SecureRandom secureRandom = new SecureRandom();
    private static final Base64.Encoder base64Encoder = Base64.getUrlEncoder().withoutPadding();

    public ApiKeyService(ApiKeyRepository apiKeyRepository, TenantRepository tenantRepository) {
        this.apiKeyRepository = apiKeyRepository;
        this.tenantRepository = tenantRepository;
    }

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

    // Create and persist a new key for the given tenant; the plaintext value is only ever returned here.
    // Uses a lazy reference rather than loading the full Tenant row, since only its id is needed for the FK.
    public ApiKey createKey(Long tenantId, String name) {
        ApiKey apiKey = new ApiKey();
        apiKey.setApiKey(generateApiKeyString());
        apiKey.setName(name);
        apiKey.setActive(true);
        apiKey.setTenant(tenantRepository.getReferenceById(tenantId));
        ApiKey saved = apiKeyRepository.save(apiKey);
        logger.info("Created API key {} ('{}') for tenant {}", saved.getId(), name, tenantId);
        return saved;
    }

    // Soft-revoke a key, scoped to its owning tenant so one tenant can't revoke another's key
    public ApiKey revoke(Long tenantId, Long keyId) {
        ApiKey apiKey = apiKeyRepository.findByIdAndTenantId(keyId, tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("API key not found"));
        apiKey.setActive(false);
        ApiKey saved = apiKeyRepository.save(apiKey);
        logger.info("Revoked API key {} for tenant {}", keyId, tenantId);
        return saved;
    }
}
