package com.billstream.billstream.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.serializer.StringRedisSerializer;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

// Exercises the real token-bucket algorithm against a real Redis instance (localhost:6379, matching
// what's used for local dev and the docker-compose/CI redis service) rather than mocking RedisTemplate's
// hash operations, which would mostly just be re-testing the mock instead of the actual behavior.
class RateLimitingServiceTest {

    private RedisTemplate<String, Object> redisTemplate;
    private RateLimitingService service;

    @BeforeEach
    void setUp() {
        LettuceConnectionFactory connectionFactory = new LettuceConnectionFactory(
                System.getProperty("test.redis.host", "localhost"),
                Integer.parseInt(System.getProperty("test.redis.port", "6379")));
        connectionFactory.afterPropertiesSet();

        redisTemplate = new RedisTemplate<>();
        redisTemplate.setConnectionFactory(connectionFactory);
        redisTemplate.setKeySerializer(new StringRedisSerializer());
        redisTemplate.setHashKeySerializer(new StringRedisSerializer());
        redisTemplate.setHashValueSerializer(new StringRedisSerializer());
        redisTemplate.setValueSerializer(new StringRedisSerializer());
        redisTemplate.afterPropertiesSet();

        service = new RateLimitingService(redisTemplate);
    }

    // Directly seeds the bucket at "1 token left, refilled this instant" instead of consuming it via
    // real calls, so the assertion is independent of how long that takes to run.
    private void seedBucketAtOneTokenRemaining(String redisKeyPrefix, String identifier) {
        Map<String, String> seed = new HashMap<>();
        seed.put("tokens", "1");
        seed.put("lastRefillTime", String.valueOf(System.currentTimeMillis() / 1000));
        redisTemplate.opsForHash().putAll(redisKeyPrefix + identifier, seed);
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
    void isGatewayRequestAllowed_permitsRequestsWellUnderCapacity() {
        String apiKey = "test-gateway-" + UUID.randomUUID();

        for (int i = 0; i < 5; i++) {
            assertThat(service.isGatewayRequestAllowed(apiKey))
                    .as("request %d should be allowed", i + 1)
                    .isTrue();
        }
    }

    @Test
    void isGatewayRequestAllowed_blocksOnceCapacityIsExhausted() {
        // Seeded rather than reached via 100 real calls: on a loaded CI runner, 100 sequential Redis
        // round-trips can take over a second of real wall-clock time, and since tokens correctly
        // refill based on elapsed time (100 capacity / 100-per-minute refill needs just 1 elapsed
        // second to grant a bonus token), that was intermittently letting a 101st request through -
        // a timing-fragile test assumption, not a bug in the rate limiter itself. Seeding the boundary
        // state directly makes the assertion independent of how long real calls happen to take.
        String apiKey = "test-gateway-" + UUID.randomUUID();
        seedBucketAtOneTokenRemaining("ratelimit:", apiKey);

        assertThat(service.isGatewayRequestAllowed(apiKey)).isTrue();  // consumes the last token
        assertThat(service.isGatewayRequestAllowed(apiKey)).isFalse(); // bucket empty, no time has passed
    }
}
