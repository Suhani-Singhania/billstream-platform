package com.billstream.billstream.controller;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.models.UsageRecord;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.TenantRepository;
import com.billstream.billstream.repositories.UsageRecordRepository;
import com.billstream.billstream.security.TestAuth;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class DashboardControllerTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private TenantRepository tenantRepository;
    @Autowired
    private ApiKeyRepository apiKeyRepository;
    @Autowired
    private UsageRecordRepository usageRecordRepository;

    @Test
    void getDashboardData_requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/dashboard")).andExpect(status().isUnauthorized());
    }

    @Test
    void getDashboardData_reflectsOnlyTheCallersTenantUsage() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Acme"));
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey("bs_dashboard_test");
        key.setName("Dashboard Test Key");
        key.setActive(true);
        apiKeyRepository.save(key);

        for (int i = 0; i < 3; i++) {
            usageRecordRepository.save(new UsageRecord(tenant, key, "/api/dashboard", "GET", 200));
        }

        // Another tenant's traffic must not bleed into this tenant's numbers.
        Tenant otherTenant = tenantRepository.save(new Tenant("Other Co"));
        ApiKey otherKey = new ApiKey();
        otherKey.setTenant(otherTenant);
        otherKey.setApiKey("bs_other_dashboard_test");
        otherKey.setName("Other Dashboard Test Key");
        otherKey.setActive(true);
        apiKeyRepository.save(otherKey);
        usageRecordRepository.save(new UsageRecord(otherTenant, otherKey, "/api/dashboard", "GET", 200));

        mockMvc.perform(get("/api/dashboard").with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRequests").value(3))
                .andExpect(jsonPath("$.activeApiKeys").value(1))
                .andExpect(jsonPath("$.quotaLimit").value(10000));
    }
}
