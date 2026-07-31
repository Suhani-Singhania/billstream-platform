package com.billstream.billstream.controller;

import com.billstream.billstream.security.TestAuth;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private String uniqueUsername(String prefix) {
        // Kept short: TenantRegisterRequest caps usernames at 20 characters.
        return prefix + UUID.randomUUID().toString().substring(0, 8);
    }

    private void register(String username, String email, String password) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType("application/json")
                        .content(objectMapper.writeValueAsString(new java.util.HashMap<>(java.util.Map.of(
                                "companyName", "Test Co",
                                "username", username,
                                "email", email,
                                "password", password
                        )))))
                .andExpect(status().isCreated());
    }

    @Test
    void register_createsATenantAndReturns201WithAnApiKey() throws Exception {
        String username = uniqueUsername("reg");

        mockMvc.perform(post("/api/auth/register")
                        .contentType("application/json")
                        .content("""
                                {"companyName":"Acme","username":"%s","email":"%s@example.com","password":"password123"}
                                """.formatted(username, username)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.message").exists())
                .andExpect(jsonPath("$.apiKey").exists());
    }

    @Test
    void register_rejectsADuplicateUsernameWith400() throws Exception {
        String username = uniqueUsername("dup");
        register(username, username + "@example.com", "password123");

        mockMvc.perform(post("/api/auth/register")
                        .contentType("application/json")
                        .content("""
                                {"companyName":"Acme2","username":"%s","email":"other-%s@example.com","password":"password123"}
                                """.formatted(username, username)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Username is already taken"));
    }

    @Test
    void register_rejectsMissingFieldsWith400AndFieldLevelErrors() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType("application/json")
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Validation failed"))
                .andExpect(jsonPath("$.fields.username").exists())
                .andExpect(jsonPath("$.fields.password").exists())
                .andExpect(jsonPath("$.fields.email").exists())
                .andExpect(jsonPath("$.fields.companyName").exists());
    }

    @Test
    void login_returnsATokenForCorrectCredentials() throws Exception {
        String username = uniqueUsername("log");
        register(username, username + "@example.com", "password123");

        mockMvc.perform(post("/api/auth/login")
                        .contentType("application/json")
                        .content("""
                                {"username":"%s","password":"password123"}
                                """.formatted(username)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").exists())
                .andExpect(jsonPath("$.companyName").value("Test Co"))
                .andExpect(jsonPath("$.expiresInHours").value(10));
    }

    @Test
    void login_rejectsAWrongPasswordWith401() throws Exception {
        String username = uniqueUsername("wp");
        register(username, username + "@example.com", "password123");

        mockMvc.perform(post("/api/auth/login")
                        .contentType("application/json")
                        .content("""
                                {"username":"%s","password":"wrong-password"}
                                """.formatted(username)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid username or password"));
    }

    @Test
    void login_rejectsAnUnknownUserWith401WithoutRevealingWhichPartWasWrong() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType("application/json")
                        .content("""
                                {"username":"does-not-exist","password":"whatever"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid username or password"));
    }

    @Test
    void login_isRateLimitedAfterTenAttemptsForTheSameUsername() throws Exception {
        String username = uniqueUsername("rl");
        String body = """
                {"username":"%s","password":"wrong"}
                """.formatted(username);

        for (int i = 0; i < 10; i++) {
            mockMvc.perform(post("/api/auth/login").contentType("application/json").content(body))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post("/api/auth/login").contentType("application/json").content(body))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").exists());
    }

    @Test
    void profile_requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/auth/profile"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void profile_returnsTheAuthenticatedUsersOwnDetails() throws Exception {
        String username = uniqueUsername("prof");
        register(username, username + "@example.com", "password123");

        // The controller re-resolves tenantId from the DB via the username, so any tenantId works here.
        mockMvc.perform(get("/api/auth/profile").with(TestAuth.as(username, 1L)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(username))
                .andExpect(jsonPath("$.companyName").value("Test Co"))
                .andExpect(jsonPath("$.roles", hasSize(1)));
    }

    @Test
    void logout_requiresAuthenticationButAlwaysSucceedsOtherwise() throws Exception {
        mockMvc.perform(post("/api/auth/logout")).andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/logout").with(TestAuth.as("anyone", 1L)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").exists());
    }
}
