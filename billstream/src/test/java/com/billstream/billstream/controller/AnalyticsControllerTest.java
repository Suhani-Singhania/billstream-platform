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
class AnalyticsControllerTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private TenantRepository tenantRepository;
    @Autowired
    private ApiKeyRepository apiKeyRepository;
    @Autowired
    private UsageRecordRepository usageRecordRepository;

    @Test
    void getAnalyticsData_requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/analytics")).andExpect(status().isUnauthorized());
    }

    @Test
    void getAnalyticsData_splitsSuccessAndFailureAndBreaksDownByEndpoint() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Acme"));
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey("bs_analytics_test");
        key.setName("Analytics Test Key");
        key.setActive(true);
        apiKeyRepository.save(key);

        usageRecordRepository.save(new UsageRecord(tenant, key, "/api/dashboard", "GET", 200));
        usageRecordRepository.save(new UsageRecord(tenant, key, "/api/dashboard", "GET", 200));
        usageRecordRepository.save(new UsageRecord(tenant, key, "/api/analytics", "GET", 500));

        mockMvc.perform(get("/api/analytics").with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.successRequests").value(2))
                .andExpect(jsonPath("$.failureRequests").value(1))
                .andExpect(jsonPath("$.topEndpoints['/api/dashboard']").value(2))
                .andExpect(jsonPath("$.timeline", org.hamcrest.Matchers.hasSize(1)));
    }
}
