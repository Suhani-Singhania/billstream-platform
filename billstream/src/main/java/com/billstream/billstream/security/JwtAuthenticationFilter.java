package com.billstream.billstream.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtUtil jwtUtil;

    // Inject our working JwtUtil bean
    public JwtAuthenticationFilter(JwtUtil jwtUtil) {
        this.jwtUtil = jwtUtil;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {

        // 1. Extract the Authorization Header from the incoming HTTP request
        final String authorizationHeader = request.getHeader("Authorization");

        String username = null;
        String jwtToken = null;

        // 2. JWT Tokens are always transmitted as a 'Bearer <token_string>' format
        if (authorizationHeader != null && authorizationHeader.startsWith("Bearer ")) {
            jwtToken = authorizationHeader.substring(7);
            try {
                username = jwtUtil.extractUsername(jwtToken);
            } catch (Exception e) {
                logger.error("Unable to extract username from JWT Token: " + e.getMessage());
            }
        }

        // 3. If a valid username is found and the user session isn't authenticated yet
        if (username != null && SecurityContextHolder.getContext().getAuthentication() == null) {

            // Validate the token cryptographically
            if (jwtUtil.validateToken(jwtToken, username)) {

                // Extract tenantId from the token and carry it as the principal itself, so downstream
                // controllers can read it directly off the SecurityContext instead of re-querying the
                // database for the user on every single authenticated request.
                Long tenantId = jwtUtil.extractTenantId(jwtToken);
                UserPrincipal principal = new UserPrincipal(username, tenantId);

                // ROLE_USER marks this as a real human/JWT session, distinct from ApiKeyFilter's
                // ROLE_API_CLIENT - SecurityConfig uses that distinction to keep account-management and
                // billing-mutation endpoints off-limits to gateway API keys.
                UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                        principal, null, Collections.singletonList(new SimpleGrantedAuthority("ROLE_USER")));

                authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));

                // Set the user context explicitly inside Spring Security context memory
                SecurityContextHolder.getContext().setAuthentication(authToken);
            }
        }

        // 4. Pass the request down the pipeline filter chain
        filterChain.doFilter(request, response);
    }
}