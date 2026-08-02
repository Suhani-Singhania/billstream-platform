package com.billstream.billstream.security;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.service.ApiKeyService;
import com.billstream.billstream.service.RateLimitingService;
import com.billstream.billstream.service.UsageRecordService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.Optional;

@Component
public class ApiKeyFilter extends OncePerRequestFilter {

    private static final Logger logger = LoggerFactory.getLogger(ApiKeyFilter.class);

    private final ApiKeyService apiKeyService;
    private final UsageRecordService usageRecordService;
    private final RateLimitingService rateLimitingService;

    public ApiKeyFilter(ApiKeyService apiKeyService, UsageRecordService usageRecordService,
                         RateLimitingService rateLimitingService) {
        this.apiKeyService = apiKeyService;
        this.usageRecordService = usageRecordService;
        this.rateLimitingService = rateLimitingService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        // 1. Look for the X-API-KEY header in the incoming HTTP request
        String requestApiKey = request.getHeader("X-API-KEY");

        // Tracks the key to log usage for, once the real response status is known - null means
        // "no API-key auth on this request" (a plain JWT/anonymous request), which never gets logged here.
        ApiKey authenticatedKey = null;

        if (requestApiKey != null) {
            // 2. Validate the key against the database via our service
            Optional<ApiKey> validKeyOpt = apiKeyService.validateApiKey(requestApiKey);

            if (validKeyOpt.isPresent()) {
                ApiKey apiKeyEntity = validKeyOpt.get();

                // --- PHASE 7 REDIS RATE LIMITER CHECK ---
                boolean allowed = rateLimitingService.isGatewayRequestAllowed(requestApiKey);

                if (!allowed) {
                    logger.warn("Rate limit exceeded for API key id {} (tenant {})",
                            apiKeyEntity.getId(), apiKeyEntity.getTenant().getId());

                    // The request never reaches the controller in this case, so the real status (429)
                    // is already known here - nothing to defer.
                    usageRecordService.recordUsage(
                            apiKeyEntity,
                            request.getRequestURI(),
                            request.getMethod(),
                            429 // Too Many Requests status code
                    );

                    // Drop the connection immediately at the firewall filter boundary
                    response.setStatus(429);
                    response.setContentType("application/json");
                    response.getWriter().write("{\"error\": \"Rate Limit Exceeded. Upgrade your plan.\"}");
                    return;
                }
                // ----------------------------------------

                // 3. Authenticate the request in Spring Security's context. Uses the same UserPrincipal
                // type JwtAuthenticationFilter does (not a bare String) so that controllers reading
                // @AuthenticationPrincipal UserPrincipal work identically regardless of which auth
                // mechanism was used - previously this was a plain String principal, which meant
                // @AuthenticationPrincipal UserPrincipal silently resolved to null for API-key-
                // authenticated requests, and every controller NPE'd on principal.tenantId() (500).
                UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                        new UserPrincipal(apiKeyEntity.getTenant().getCompanyName(), apiKeyEntity.getTenant().getId()),
                        null,
                        Collections.singletonList(new SimpleGrantedAuthority("ROLE_API_CLIENT"))
                );

                SecurityContextHolder.getContext().setAuthentication(authentication);

                // Usage is logged below, after the controller has actually run, with its real status -
                // not assumed to be 200 before the request has even been processed.
                authenticatedKey = apiKeyEntity;
            } else {
                logger.warn("Rejected request with invalid/unknown API key from {}", request.getRemoteAddr());
                // If a key was provided but it's invalid/revoked, block it immediately
                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                response.getWriter().write("Invalid or Deactivated API Key.");
                return;
            }
        }

        // Pass control to the next filter in the security chain
        filterChain.doFilter(request, response);

        // Now that the controller (or GlobalExceptionHandler) has run, response.getStatus() reflects
        // what the caller actually received - log that, not a status assumed in advance.
        if (authenticatedKey != null) {
            usageRecordService.recordUsage(
                    authenticatedKey,
                    request.getRequestURI(),
                    request.getMethod(),
                    response.getStatus()
            );
        }
    }
}
