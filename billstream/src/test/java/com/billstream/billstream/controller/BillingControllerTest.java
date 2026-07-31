package com.billstream.billstream.controller;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.TenantRepository;
import com.billstream.billstream.security.TestAuth;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class BillingControllerTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private TenantRepository tenantRepository;
    @Autowired
    private ApiKeyRepository apiKeyRepository;

    @Test
    void getInvoices_requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/billing/invoices")).andExpect(status().isUnauthorized());
    }

    @Test
    void getInvoices_returnsAnEmptyListForATenantWithNoInvoicesYet() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Acme"));

        mockMvc.perform(get("/api/billing/invoices").with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", org.hamcrest.Matchers.hasSize(0)));
    }

    @Test
    void generateInvoice_returns409WhenTenantHasNoActiveApiKey() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Acme"));

        mockMvc.perform(post("/api/billing/invoices/generate").with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").exists());
    }

    @Test
    void generateInvoice_returns201AndPersistsAnInvoiceWhenAnActiveKeyExists() throws Exception {
        Tenant tenant = tenantRepository.save(new Tenant("Acme"));
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey("bs_billing_test");
        key.setName("Billing Test Key");
        key.setActive(true);
        apiKeyRepository.save(key);

        mockMvc.perform(post("/api/billing/invoices/generate").with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.totalRequests").value(0))
                .andExpect(jsonPath("$.amountDue").value(0.0));

        mockMvc.perform(get("/api/billing/invoices").with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", org.hamcrest.Matchers.hasSize(1)));
    }
}
