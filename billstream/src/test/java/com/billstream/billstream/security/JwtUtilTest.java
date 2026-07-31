package com.billstream.billstream.security;

import io.jsonwebtoken.security.SignatureException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtUtilTest {

    private JwtUtil jwtUtil;

    @BeforeEach
    void setUp() {
        jwtUtil = new JwtUtil();
        // Deterministic 32-byte base64 key so tests are reproducible, mirroring how a real deployment
        // would configure JWT_SECRET. initSigningKey() is normally invoked by Spring via @PostConstruct.
        ReflectionTestUtils.setField(jwtUtil, "configuredSecret",
                "dGVzdC1zZWNyZXQta2V5LWZvci1qdW5pdC10ZXN0cy1vbmx5LW5vdC1mb3ItcHJvZHVjdGlvbi11c2U=");
        ReflectionTestUtils.invokeMethod(jwtUtil, "initSigningKey");
    }

    @Test
    void generateToken_embedsUsernameAndTenantId() {
        String token = jwtUtil.generateToken("alice", 42L);

        assertThat(jwtUtil.extractUsername(token)).isEqualTo("alice");
        assertThat(jwtUtil.extractTenantId(token)).isEqualTo(42L);
    }

    @Test
    void validateToken_returnsTrueForMatchingUsernameAndUnexpiredToken() {
        String token = jwtUtil.generateToken("bob", 1L);

        assertThat(jwtUtil.validateToken(token, "bob")).isTrue();
    }

    @Test
    void validateToken_returnsFalseWhenUsernameDoesNotMatch() {
        String token = jwtUtil.generateToken("bob", 1L);

        assertThat(jwtUtil.validateToken(token, "someone-else")).isFalse();
    }

    @Test
    void extractUsername_rejectsTokenSignedWithADifferentKey() {
        JwtUtil otherIssuer = new JwtUtil();
        ReflectionTestUtils.setField(otherIssuer, "configuredSecret",
                "YW5vdGhlci1jb21wbGV0ZWx5LWRpZmZlcmVudC1zaWduaW5nLWtleS1mb3ItdGhpcy10ZXN0Cg==");
        ReflectionTestUtils.invokeMethod(otherIssuer, "initSigningKey");
        String tokenFromOtherIssuer = otherIssuer.generateToken("mallory", 1L);

        assertThatThrownBy(() -> jwtUtil.extractUsername(tokenFromOtherIssuer))
                .isInstanceOf(SignatureException.class);
    }

    @Test
    void initSigningKey_generatesAWorkingKeyWhenNoSecretIsConfigured() {
        JwtUtil noSecretConfigured = new JwtUtil();
        ReflectionTestUtils.setField(noSecretConfigured, "configuredSecret", "");
        ReflectionTestUtils.invokeMethod(noSecretConfigured, "initSigningKey");

        String token = noSecretConfigured.generateToken("carol", 7L);

        assertThat(noSecretConfigured.validateToken(token, "carol")).isTrue();
        assertThat(noSecretConfigured.extractTenantId(token)).isEqualTo(7L);
    }
}
