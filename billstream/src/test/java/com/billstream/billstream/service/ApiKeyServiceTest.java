package com.billstream.billstream.service;

import com.billstream.billstream.exception.ResourceNotFoundException;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.TenantRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ApiKeyServiceTest {

    @Mock
    private ApiKeyRepository apiKeyRepository;

    @Mock
    private TenantRepository tenantRepository;

    private ApiKeyService apiKeyService;

    @BeforeEach
    void setUp() {
        apiKeyService = new ApiKeyService(apiKeyRepository, tenantRepository);
    }

    @Test
    void generateApiKeyString_hasTheExpectedPrefixAndIsUnpredictable() {
        String first = apiKeyService.generateApiKeyString();
        String second = apiKeyService.generateApiKeyString();

        assertThat(first).startsWith("bs_");
        assertThat(second).startsWith("bs_");
        assertThat(first).isNotEqualTo(second);
    }

    @Test
    void validateApiKey_returnsEmptyWhenKeyDoesNotExist() {
        when(apiKeyRepository.findByApiKey("bs_unknown")).thenReturn(Optional.empty());

        assertThat(apiKeyService.validateApiKey("bs_unknown")).isEmpty();
    }

    @Test
    void validateApiKey_returnsEmptyWhenKeyIsRevoked() {
        ApiKey revoked = new ApiKey();
        revoked.setActive(false);
        when(apiKeyRepository.findByApiKey("bs_revoked")).thenReturn(Optional.of(revoked));

        assertThat(apiKeyService.validateApiKey("bs_revoked")).isEmpty();
    }

    @Test
    void validateApiKey_returnsTheKeyWhenActive() {
        ApiKey active = new ApiKey();
        active.setActive(true);
        when(apiKeyRepository.findByApiKey("bs_active")).thenReturn(Optional.of(active));

        assertThat(apiKeyService.validateApiKey("bs_active")).contains(active);
    }

    @Test
    void createKey_persistsAnActiveKeyScopedToTheGivenTenantWithoutLoadingTheFullTenantRow() {
        Tenant tenantRef = new Tenant();
        tenantRef.setId(5L);
        when(tenantRepository.getReferenceById(5L)).thenReturn(tenantRef);
        when(apiKeyRepository.save(any(ApiKey.class))).thenAnswer(inv -> inv.getArgument(0));

        ApiKey created = apiKeyService.createKey(5L, "CI Test Key");

        ArgumentCaptor<ApiKey> captor = ArgumentCaptor.forClass(ApiKey.class);
        verify(apiKeyRepository).save(captor.capture());
        ApiKey saved = captor.getValue();

        assertThat(saved.getName()).isEqualTo("CI Test Key");
        assertThat(saved.isActive()).isTrue();
        assertThat(saved.getApiKey()).startsWith("bs_");
        assertThat(saved.getTenant()).isSameAs(tenantRef);
        assertThat(created).isSameAs(saved);
        // Only a lazy reference was requested - never the full tenant row via findById.
        verify(tenantRepository, never()).findById(any());
    }

    @Test
    void revoke_flipsActiveToFalseWhenTheKeyBelongsToTheTenant() {
        ApiKey key = new ApiKey();
        key.setActive(true);
        when(apiKeyRepository.findByIdAndTenantId(9L, 5L)).thenReturn(Optional.of(key));
        when(apiKeyRepository.save(key)).thenReturn(key);

        ApiKey result = apiKeyService.revoke(5L, 9L);

        assertThat(result.isActive()).isFalse();
    }

    @Test
    void revoke_throwsResourceNotFoundWhenKeyDoesNotBelongToTenant() {
        when(apiKeyRepository.findByIdAndTenantId(9L, 5L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> apiKeyService.revoke(5L, 9L))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(apiKeyRepository, never()).save(any());
    }

    @Test
    void listForTenant_delegatesToTheOrderedRepositoryQuery() {
        ApiKey a = new ApiKey();
        ApiKey b = new ApiKey();
        when(apiKeyRepository.findByTenantIdOrderByCreatedAtDesc(5L)).thenReturn(List.of(a, b));

        assertThat(apiKeyService.listForTenant(5L)).containsExactly(a, b);
    }
}
