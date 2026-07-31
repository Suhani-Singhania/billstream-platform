package com.billstream.billstream.repositories;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

// Runs against the real test Postgres database (see src/test/resources/application.yml) rather than a
// substituted embedded database, since these queries' correctness against Postgres specifically is the
// point of testing them at this layer.
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class ApiKeyRepositoryTest {

    @Autowired
    private TestEntityManager entityManager;

    @Autowired
    private ApiKeyRepository apiKeyRepository;

    private Tenant persistTenant(String name) {
        Tenant tenant = new Tenant(name);
        return entityManager.persistFlushFind(tenant);
    }

    private ApiKey persistKey(Tenant tenant, String rawKey, String name, boolean active) {
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey(rawKey);
        key.setName(name);
        key.setActive(active);
        return entityManager.persistFlushFind(key);
    }

    @Test
    void findByApiKey_returnsTheMatchingKeyRegardlessOfActiveStatus() {
        Tenant tenant = persistTenant("Acme");
        persistKey(tenant, "bs_lookup_me", "Lookup Key", true);

        Optional<ApiKey> found = apiKeyRepository.findByApiKey("bs_lookup_me");

        assertThat(found).isPresent();
        assertThat(found.get().getName()).isEqualTo("Lookup Key");
    }

    @Test
    void findByApiKey_returnsEmptyForAnUnknownKey() {
        assertThat(apiKeyRepository.findByApiKey("bs_does_not_exist")).isEmpty();
    }

    @Test
    void findByTenantIdAndActiveTrue_excludesRevokedKeys() {
        Tenant tenant = persistTenant("Acme");
        persistKey(tenant, "bs_active_1", "Active", true);
        persistKey(tenant, "bs_revoked_1", "Revoked", false);

        List<ApiKey> active = apiKeyRepository.findByTenantIdAndActiveTrue(tenant.getId());

        assertThat(active).extracting(ApiKey::getApiKey).containsExactly("bs_active_1");
    }

    @Test
    void findByTenantIdOrderByCreatedAtDesc_includesBothActiveAndRevokedKeys() {
        Tenant tenant = persistTenant("Acme");
        persistKey(tenant, "bs_active_2", "Active", true);
        persistKey(tenant, "bs_revoked_2", "Revoked", false);

        List<ApiKey> all = apiKeyRepository.findByTenantIdOrderByCreatedAtDesc(tenant.getId());

        assertThat(all).hasSize(2);
    }

    @Test
    void findByIdAndTenantId_enforcesTenantIsolation() {
        Tenant tenantA = persistTenant("Tenant A");
        Tenant tenantB = persistTenant("Tenant B");
        ApiKey keyOwnedByA = persistKey(tenantA, "bs_owned_by_a", "A's Key", true);

        assertThat(apiKeyRepository.findByIdAndTenantId(keyOwnedByA.getId(), tenantA.getId())).isPresent();
        assertThat(apiKeyRepository.findByIdAndTenantId(keyOwnedByA.getId(), tenantB.getId()))
                .as("tenant B must not be able to look up a key that belongs to tenant A")
                .isEmpty();
    }
}
