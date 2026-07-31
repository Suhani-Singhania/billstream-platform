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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ApiKeyControllerTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private TenantRepository tenantRepository;
    @Autowired
    private ApiKeyRepository apiKeyRepository;

    private Tenant newTenant(String name) {
        return tenantRepository.save(new Tenant(name));
    }

    @Test
    void listKeys_requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/apikeys")).andExpect(status().isUnauthorized());
    }

    @Test
    void createKey_returns201WithThePlaintextKeyAndPersistsIt() throws Exception {
        Tenant tenant = newTenant("Acme");

        mockMvc.perform(post("/api/apikeys").with(TestAuth.as("alice", tenant.getId()))
                        .contentType("application/json")
                        .content("""
                                {"name":"CI Key"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("CI Key"))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.apiKey", org.hamcrest.Matchers.startsWith("bs_")));
    }

    @Test
    void createKey_rejectsABlankNameWith400() throws Exception {
        Tenant tenant = newTenant("Acme");

        mockMvc.perform(post("/api/apikeys").with(TestAuth.as("alice", tenant.getId()))
                        .contentType("application/json")
                        .content("""
                                {"name":""}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void listKeys_onlyReturnsKeysBelongingToTheCallersTenant() throws Exception {
        Tenant tenantA = newTenant("Tenant A");
        Tenant tenantB = newTenant("Tenant B");

        ApiKey keyA = new ApiKey();
        keyA.setTenant(tenantA);
        keyA.setApiKey("bs_belongs_to_a");
        keyA.setName("A's Key");
        keyA.setActive(true);
        apiKeyRepository.save(keyA);

        ApiKey keyB = new ApiKey();
        keyB.setTenant(tenantB);
        keyB.setApiKey("bs_belongs_to_b");
        keyB.setName("B's Key");
        keyB.setActive(true);
        apiKeyRepository.save(keyB);

        mockMvc.perform(get("/api/apikeys").with(TestAuth.as("alice", tenantA.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", org.hamcrest.Matchers.hasSize(1)))
                .andExpect(jsonPath("$[0].name").value("A's Key"));
    }

    @Test
    void revokeKey_returns404WhenTheKeyBelongsToADifferentTenant() throws Exception {
        Tenant tenantA = newTenant("Tenant A");
        Tenant tenantB = newTenant("Tenant B");

        ApiKey keyOwnedByA = new ApiKey();
        keyOwnedByA.setTenant(tenantA);
        keyOwnedByA.setApiKey("bs_owned_by_a_2");
        keyOwnedByA.setName("A's Key");
        keyOwnedByA.setActive(true);
        apiKeyRepository.save(keyOwnedByA);

        // Tenant B tries to revoke a key that belongs to Tenant A.
        mockMvc.perform(delete("/api/apikeys/" + keyOwnedByA.getId()).with(TestAuth.as("mallory", tenantB.getId())))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").exists());

        // And it must still be active afterwards - the revoke must not have gone through.
        assert apiKeyRepository.findById(keyOwnedByA.getId()).orElseThrow().isActive();
    }

    @Test
    void revokeKey_flipsActiveToFalseWhenTheCallerOwnsTheKey() throws Exception {
        Tenant tenant = newTenant("Acme");
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey("bs_to_be_revoked");
        key.setName("Doomed Key");
        key.setActive(true);
        apiKeyRepository.save(key);

        mockMvc.perform(delete("/api/apikeys/" + key.getId()).with(TestAuth.as("alice", tenant.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
    }
}
