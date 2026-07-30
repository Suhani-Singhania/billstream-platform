package com.billstream.billstream.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;
import java.security.Key;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

@Component
public class JwtUtil {

    private static final Logger logger = LoggerFactory.getLogger(JwtUtil.class);

    @Value("${jwt.secret:}")
    private String configuredSecret;

    // Signing key for HMAC-SHA. Loaded from jwt.secret (JWT_SECRET env var) if configured; otherwise a
    // random key is generated for local dev convenience, which means every app restart invalidates all
    // previously issued tokens - fine locally, not acceptable beyond that (see application.yml comment).
    private Key secretKey;

    @PostConstruct
    private void initSigningKey() {
        if (configuredSecret != null && !configuredSecret.isBlank()) {
            secretKey = Keys.hmacShaKeyFor(Decoders.BASE64.decode(configuredSecret));
        } else {
            logger.warn("JWT_SECRET is not set - generating an ephemeral signing key for this run only. " +
                    "All existing sessions will be invalidated on the next restart. Set JWT_SECRET " +
                    "(e.g. `openssl rand -base64 32`) for anything beyond local development.");
            secretKey = Keys.secretKeyFor(SignatureAlgorithm.HS256);
        }
    }

    // Token valid duration: 10 Hours (in milliseconds)
    private final long tokenValidity = 1000 * 60 * 60 * 10;

    // Extract username from token
    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    // Extract tenant ID from token claims
    public Long extractTenantId(String token) {
        final Claims claims = extractAllClaims(token);
        return claims.get("tenantId", Long.class);
    }

    // Extract token expiration date
    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parserBuilder()
                .setSigningKey(secretKey)
                .build()
                .parseClaimsJws(token)
                .getBody();
    }

    private Boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    // Generate token containing user information and multi-tenant ID
    public String generateToken(String username, Long tenantId) {
        Map<String, Object> claims = new HashMap<>();
        claims.put("tenantId", tenantId); // Crucial for multi-tenancy validation
        return createToken(claims, username);
    }

    private String createToken(Map<String, Object> claims, String subject) {
        return Jwts.builder()
                .setClaims(claims)
                .setSubject(subject)
                .setIssuedAt(new Date(System.currentTimeMillis()))
                .setExpiration(new Date(System.currentTimeMillis() + tokenValidity))
                .signWith(secretKey, SignatureAlgorithm.HS256)
                .compact();
    }

    // Validate if token matches user context and isn't expired
    public Boolean validateToken(String token, String username) {
        final String extractedUsername = extractUsername(token);
        return (extractedUsername.equals(username) && !isTokenExpired(token));
    }
}