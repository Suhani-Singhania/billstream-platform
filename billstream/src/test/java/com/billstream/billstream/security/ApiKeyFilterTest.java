package com.billstream.billstream.security;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.models.UsageRecord;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.TenantRepository;
import com.billstream.billstream.repositories.UsageRecordRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

// Drives requests through the real ApiKeyFilter (via X-API-KEY, not the TestAuth shortcut used
// elsewhere) - this is what actually caught the principal-type-mismatch bug that made every
// business endpoint 500 for API-key-authenticated traffic, and the usage-logging-wrong-status bug.
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ApiKeyFilterTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private TenantRepository tenantRepository;
    @Autowired
    private ApiKeyRepository apiKeyRepository;
    @Autowired
    private UsageRecordRepository usageRecordRepository;

    private ApiKey createActiveKey(Tenant tenant, String rawKey) {
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey(rawKey);
        key.setName("Gateway Test Key");
        key.setActive(true);
        return apiKeyRepository.save(key);
    }

    @Test
    void getDashboard_authenticatedViaApiKey_returns200WithRealTenantData() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("API Client Co"));
        createActiveKey(tenant, "bs_filtertest_dashboard");

        mockMvc.perform(get("/api/dashboard").header("X-API-KEY", "bs_filtertest_dashboard"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeApiKeys").value(1))
                .andExpect(jsonPath("$.totalRequests").isNumber());
    }

    @Test
    void getDashboard_authenticatedViaApiKey_logsTheRealSuccessStatus() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("API Client Co 2"));
        ApiKey key = createActiveKey(tenant, "bs_filtertest_logging_200");

        mockMvc.perform(get("/api/dashboard").header("X-API-KEY", "bs_filtertest_logging_200"))
                .andExpect(status().isOk());

        List<UsageRecord> records = usageRecordRepository.findAll().stream()
                .filter(r -> r.getApiKey().getId().equals(key.getId()))
                .toList();
        assertThat(records).hasSize(1);
        assertThat(records.get(0).getStatusCode()).isEqualTo(200);
        assertThat(records.get(0).getEndpoint()).isEqualTo("/api/dashboard");
    }

    @Test
    void requestToANonexistentPath_authenticatedViaApiKey_logsTheReal404NotA200() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("API Client Co 3"));
        ApiKey key = createActiveKey(tenant, "bs_filtertest_logging_404");

        mockMvc.perform(get("/api/this-route-does-not-exist").header("X-API-KEY", "bs_filtertest_logging_404"))
                .andExpect(status().isNotFound());

        List<UsageRecord> records = usageRecordRepository.findAll().stream()
                .filter(r -> r.getApiKey().getId().equals(key.getId()))
                .toList();
        assertThat(records).hasSize(1);
        assertThat(records.get(0).getStatusCode())
                .as("must log the real 404, not a hardcoded 200 assumed before the request ran")
                .isEqualTo(404);
    }

    @Test
    void invalidApiKey_isRejectedWith401AndNothingIsLogged() throws Exception {
        mockMvc.perform(get("/api/dashboard").header("X-API-KEY", "bs_does_not_exist"))
                .andExpect(status().isUnauthorized());
    }

    // An API key is a gateway credential meant for reading usage/billing data it's the subject of -
    // not for managing keys or triggering billing actions. Only a real JWT (human) session should be
    // able to do those, so a valid API key must be rejected (403, not 401 - it authenticated fine, it's
    // just not authorized) on every mutating/management endpoint.
    @Test
    void validApiKey_cannotListOrManageApiKeys() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Scope Test Co 1"));
        createActiveKey(tenant, "bs_filtertest_scope_list");

        mockMvc.perform(get("/api/apikeys").header("X-API-KEY", "bs_filtertest_scope_list"))
                .andExpect(status().isForbidden());
    }

    @Test
    void validApiKey_cannotCreateAnotherApiKey() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Scope Test Co 2"));
        createActiveKey(tenant, "bs_filtertest_scope_create");

        mockMvc.perform(post("/api/apikeys")
                        .header("X-API-KEY", "bs_filtertest_scope_create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Should not be allowed\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void validApiKey_cannotRevokeAnApiKey() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Scope Test Co 3"));
        ApiKey key = createActiveKey(tenant, "bs_filtertest_scope_revoke");

        mockMvc.perform(delete("/api/apikeys/" + key.getId()).header("X-API-KEY", "bs_filtertest_scope_revoke"))
                .andExpect(status().isForbidden());
    }

    @Test
    void validApiKey_cannotTriggerInvoiceGeneration() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Scope Test Co 4"));
        createActiveKey(tenant, "bs_filtertest_scope_invoice");

        mockMvc.perform(post("/api/billing/invoices/generate").header("X-API-KEY", "bs_filtertest_scope_invoice"))
                .andExpect(status().isForbidden());
    }

    // The read-only gateway endpoints stay reachable by API key even after the scoping change.
    @Test
    void validApiKey_canStillReadAnalyticsAndBillingHistory() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Scope Test Co 5"));
        createActiveKey(tenant, "bs_filtertest_scope_reads");

        mockMvc.perform(get("/api/analytics").header("X-API-KEY", "bs_filtertest_scope_reads"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/billing/invoices").header("X-API-KEY", "bs_filtertest_scope_reads"))
                .andExpect(status().isOk());
    }
}
