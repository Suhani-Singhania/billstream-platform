package com.billstream.billstream.service;

import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;

@Service
public class RateLimitingService {

    private final RedisTemplate<String, Object> redisTemplate;

    public RateLimitingService(RedisTemplate<String, Object> redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    // Standard plan configuration profile for API-key gateway traffic (Requests Per Minute)
    private static final long GATEWAY_BUCKET_CAPACITY = 100;
    private static final long GATEWAY_REFILL_RATE_PER_MIN = 100;

    // Much tighter bucket for login attempts, to slow down credential-stuffing/brute-force attempts
    // without a hard lockout (which would itself be a denial-of-service vector against a real user).
    private static final long LOGIN_BUCKET_CAPACITY = 10;
    private static final long LOGIN_REFILL_RATE_PER_MIN = 10;

    private static final long REFILL_INTERVAL_SEC = 60;

    /** Rate limit for gateway traffic authenticated via X-API-KEY. */
    public boolean isGatewayRequestAllowed(String apiKey) {
        return isAllowed("ratelimit:" + apiKey, GATEWAY_BUCKET_CAPACITY, GATEWAY_REFILL_RATE_PER_MIN);
    }

    /** Rate limit for login attempts, keyed by username (or IP), to blunt brute-force attacks. */
    public boolean isLoginAttemptAllowed(String identifier) {
        return isAllowed("ratelimit:login:" + identifier, LOGIN_BUCKET_CAPACITY, LOGIN_REFILL_RATE_PER_MIN);
    }

    /**
     * Core Algorithm: token-bucket rate limiting. Returns true if the request is allowed (and consumes
     * a token), false if the bucket is empty. Shared by every caller above so the algorithm exists once.
     */
    private boolean isAllowed(String redisKey, long capacity, long refillRatePerMin) {
        long now = System.currentTimeMillis() / 1000; // Current time in seconds

        Map<Object, Object> bucket = redisTemplate.opsForHash().entries(redisKey);

        long tokens;
        long lastRefillTime;

        if (bucket.isEmpty()) {
            tokens = capacity;
            lastRefillTime = now;
        } else {
            tokens = Long.parseLong((String) bucket.get("tokens"));
            lastRefillTime = Long.parseLong((String) bucket.get("lastRefillTime"));

            long elapsedTime = now - lastRefillTime;
            long tokensToAdd = (elapsedTime * refillRatePerMin) / REFILL_INTERVAL_SEC;

            if (tokensToAdd > 0) {
                tokens = Math.min(capacity, tokens + tokensToAdd);
                lastRefillTime = now;
            }
        }

        if (tokens >= 1) {
            tokens--;

            Map<String, String> newBucketData = new HashMap<>();
            newBucketData.put("tokens", String.valueOf(tokens));
            newBucketData.put("lastRefillTime", String.valueOf(lastRefillTime));

            redisTemplate.opsForHash().putAll(redisKey, newBucketData);
            return true;
        }

        return false;
    }
}
