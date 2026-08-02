package com.billstream.billstream.repositories;

import com.billstream.billstream.models.ApiKey;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ApiKeyRepository extends JpaRepository<ApiKey, Long> {

    // Find a specific API key to validate incoming API traffic. Fetches tenant eagerly: this is read
    // by ApiKeyFilter, which runs before Spring MVC's open-in-view session is opened, so by the time
    // the filter reads apiKeyEntity.getTenant() the repository's own (already-closed) transaction-scoped
    // session is gone - a lazy tenant proxy would throw LazyInitializationException at that point.
    @Query("SELECT k FROM ApiKey k JOIN FETCH k.tenant WHERE k.apiKey = :apiKey")
    Optional<ApiKey> findByApiKey(String apiKey);

    // Fetch all active API keys belonging to a single client/tenant
    List<ApiKey> findByTenantIdAndActiveTrue(Long tenantId);

    // Fetch full key history (active + revoked) for a tenant, newest first
    List<ApiKey> findByTenantIdOrderByCreatedAtDesc(Long tenantId);

    // Fetch a single key scoped to its owning tenant, to enforce isolation on revoke
    Optional<ApiKey> findByIdAndTenantId(Long id, Long tenantId);
}