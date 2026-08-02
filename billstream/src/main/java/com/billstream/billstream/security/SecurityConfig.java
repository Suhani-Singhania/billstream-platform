package com.billstream.billstream.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final ApiKeyFilter apiKeyFilter;
    private final JsonAuthenticationEntryPoint authenticationEntryPoint;

    // Comma-separated origins allowed to call this API, e.g. "https://app.example.com,https://staging.example.com"
    @Value("${cors.allowed-origins:http://localhost:3000,http://localhost:5173}")
    private String allowedOrigins;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter, ApiKeyFilter apiKeyFilter,
                           JsonAuthenticationEntryPoint authenticationEntryPoint) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.apiKeyFilter = apiKeyFilter;
        this.authenticationEntryPoint = authenticationEntryPoint;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                // 1. Enable CORS using our dynamic implementation below
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))

                // Disable CSRF since stateless tokens handle session security
                .csrf(csrf -> csrf.disable())

                // Route security rules
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/login", "/api/auth/register").permitAll() // Only login/register are open
                        .requestMatchers("/error").permitAll() // Let Spring's internal error dispatch render instead of being blocked by auth
                        .requestMatchers("/actuator/health").permitAll() // Needed for the Docker/orchestrator healthcheck to work without credentials
                        // Gateway API keys (ROLE_API_CLIENT, via ApiKeyFilter) are read-only: usage/billing
                        // data they're meant to report on. Account and key management (listing/creating/
                        // revoking keys) and mutating billing actions require a real human JWT session
                        // (ROLE_USER) - an API key should never be able to mint or revoke other keys, or
                        // trigger a billing action, just because it was valid for reading a dashboard.
                        .requestMatchers(HttpMethod.GET, "/api/dashboard", "/api/analytics", "/api/billing/invoices")
                        .authenticated()
                        .requestMatchers("/api/apikeys", "/api/apikeys/**").hasRole("USER")
                        .requestMatchers(HttpMethod.POST, "/api/billing/invoices/generate").hasRole("USER")
                        .anyRequest().authenticated()               // Everything else, including /api/auth/profile and /logout, requires valid auth
                )

                // Enforce Stateless API session strategy
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                )

                // Without this, an unauthenticated request to a protected endpoint gets a bare 403 with
                // no body instead of a proper 401 - see JsonAuthenticationEntryPoint.
                .exceptionHandling(ex -> ex.authenticationEntryPoint(authenticationEntryPoint));

        // Check for API key presence first
        http.addFilterBefore(apiKeyFilter, UsernamePasswordAuthenticationFilter.class);

        // Chain JWT verification right after the API key block
        http.addFilterAfter(jwtAuthenticationFilter, ApiKeyFilter.class);

        return http.build();
    }

    // 2. Inline CORS setup bypassing stuck IntelliJ imports completely
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        List<String> origins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty())
                .toList();

        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(origins);
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(Arrays.asList("Authorization", "Content-Type", "X-API-KEY"));
        configuration.setExposedHeaders(Arrays.asList("Authorization"));
        configuration.setAllowCredentials(true);

        return new CorsConfigurationSource() {
            @Override
            public CorsConfiguration getCorsConfiguration(jakarta.servlet.http.HttpServletRequest request) {
                return configuration;
            }
        };
    }
}