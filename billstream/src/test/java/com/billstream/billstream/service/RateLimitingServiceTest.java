package com.billstream.billstream.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.serializer.StringRedisSerializer;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

// Exercises the real token-bucket algorithm against a real Redis instance (localhost:6379, matching
// what's used for local dev and the docker-compose/CI redis service) rather than mocking RedisTemplate's
// hash operations, which would mostly just be re-testing the mock instead of the actual behavior.
class RateLimitingServiceTest {

    private RateLimitingService service;

    @BeforeEach
    void setUp() {
        LettuceConnectionFactory connectionFactory = new LettuceConnectionFactory(
                System.getProperty("test.redis.host", "localhost"),
                Integer.parseInt(System.getProperty("test.redis.port", "6379")));
        connectionFactory.afterPropertiesSet();

        RedisTemplate<String, Object> redisTemplate = new RedisTemplate<>();
        redisTemplate.setConnectionFactory(connectionFactory);
        redisTemplate.setKeySerializer(new StringRedisSerializer());
        redisTemplate.setHashKeySerializer(new StringRedisSerializer());
        redisTemplate.setHashValueSerializer(new StringRedisSerializer());
        redisTemplate.setValueSerializer(new StringRedisSerializer());
        redisTemplate.afterPropertiesSet();

        service = new RateLimitingService(redisTemplate);
    }

    @Test
    void isLoginAttemptAllowed_permitsUpToTenAttemptsThenBlocks() {
        String identifier = "test-login-" + UUID.randomUUID();

        for (int i = 0; i < 10; i++) {
            assertThat(service.isLoginAttemptAllowed(identifier))
                    .as("attempt %d should be allowed", i + 1)
                    .isTrue();
        }

        assertThat(service.isLoginAttemptAllowed(identifier))
                .as("11th attempt within the same window should be blocked")
                .isFalse();
    }

    @Test
    void isLoginAttemptAllowed_tracksDifferentIdentifiersIndependently() {
        String userA = "test-login-a-" + UUID.randomUUID();
        String userB = "test-login-b-" + UUID.randomUUID();

        for (int i = 0; i < 10; i++) {
            service.isLoginAttemptAllowed(userA);
        }

        assertThat(service.isLoginAttemptAllowed(userA)).isFalse();
        assertThat(service.isLoginAttemptAllowed(userB)).isTrue(); // separate bucket, unaffected
    }

    @Test
    void isGatewayRequestAllowed_permitsUpToOneHundredRequestsThenBlocks() {
        String apiKey = "test-gateway-" + UUID.randomUUID();

        for (int i = 0; i < 100; i++) {
            assertThat(service.isGatewayRequestAllowed(apiKey))
                    .as("request %d should be allowed", i + 1)
                    .isTrue();
        }

        assertThat(service.isGatewayRequestAllowed(apiKey)).isFalse();
    }
}
