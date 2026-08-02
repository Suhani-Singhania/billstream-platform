package com.billstream.billstream.controller;

import com.billstream.billstream.dto.LoginRequest;
import com.billstream.billstream.dto.LoginResponse;
import com.billstream.billstream.dto.MessageResponse;
import com.billstream.billstream.dto.ProfileResponse;
import com.billstream.billstream.dto.RegisterResponse;
import com.billstream.billstream.dto.TenantRegisterRequest;
import com.billstream.billstream.exception.RateLimitExceededException;
import com.billstream.billstream.exception.UnauthorizedException;
import com.billstream.billstream.models.Role;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.models.User;
import com.billstream.billstream.repositories.RoleRepository;
import com.billstream.billstream.repositories.TenantRepository;
import com.billstream.billstream.repositories.UserRepository;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.security.JwtUtil;
import com.billstream.billstream.security.UserPrincipal;
import com.billstream.billstream.service.ApiKeyService;
import com.billstream.billstream.service.RateLimitingService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final Logger logger = LoggerFactory.getLogger(AuthController.class);

    private final TenantRepository tenantRepository;
    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final RateLimitingService rateLimitingService;
    private final ApiKeyService apiKeyService;

    public AuthController(TenantRepository tenantRepository, UserRepository userRepository,
                          RoleRepository roleRepository, PasswordEncoder passwordEncoder, JwtUtil jwtUtil,
                          RateLimitingService rateLimitingService, ApiKeyService apiKeyService) {
        this.tenantRepository = tenantRepository;
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtil = jwtUtil;
        this.rateLimitingService = rateLimitingService;
        this.apiKeyService = apiKeyService;
    }

    @PostMapping("/register")
    public ResponseEntity<RegisterResponse> registerTenant(@Valid @RequestBody TenantRegisterRequest request) {
        // 1. Check if username or email already exists
        if (userRepository.findByUsername(request.getUsername()).isPresent()) {
            throw new IllegalArgumentException("Username is already taken");
        }
        if (userRepository.findByEmail(request.getEmail()).isPresent()) {
            throw new IllegalArgumentException("Email is already registered");
        }

        // 2. Create and save the new Tenant Company context
        Tenant tenant = new Tenant(request.getCompanyName());
        Tenant savedTenant = tenantRepository.save(tenant);

        // 3. Look up standard ROLE_USER from seeded data rows
        Role userRole = roleRepository.findByName("ROLE_USER")
                .orElseThrow(() -> new IllegalStateException("Default System Security Roles not initialized"));

        // 4. Create User entity with hashed password security mapping
        User user = new User();
        user.setUsername(request.getUsername());
        user.setEmail(request.getEmail());
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setTenant(savedTenant);
        user.setRoles(Collections.singleton(userRole));

        userRepository.save(user);

        // A real, usable gateway key - not just a placeholder value, so it works immediately with
        // X-API-KEY auth against the same key returned here (see ApiKeyRepository/ApiKeyService).
        ApiKey defaultKey = apiKeyService.createKey(savedTenant.getId(), "Default Key");

        logger.info("Registered new tenant '{}' (id={}) with admin user '{}'",
                savedTenant.getCompanyName(), savedTenant.getId(), user.getUsername());

        return ResponseEntity.status(HttpStatus.CREATED).body(
                new RegisterResponse("Tenant and Admin User registered successfully", defaultKey.getApiKey()));
    }

    @PostMapping("/login")
    public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request, HttpServletRequest httpRequest) {
        // Throttle login attempts per-username to blunt brute-force/credential-stuffing attempts,
        // independent of whether the username turns out to be valid.
        if (!rateLimitingService.isLoginAttemptAllowed(request.getUsername())) {
            logger.warn("Login rate limit exceeded for username '{}' from {}",
                    request.getUsername(), httpRequest.getRemoteAddr());
            throw new RateLimitExceededException("Too many login attempts. Please try again in a minute.");
        }

        User user = userRepository.findByUsername(request.getUsername()).orElse(null);

        if (user == null || !passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            logger.warn("Failed login attempt for username '{}' from {}",
                    request.getUsername(), httpRequest.getRemoteAddr());
            throw new UnauthorizedException("Invalid username or password");
        }

        String token = jwtUtil.generateToken(user.getUsername(), user.getTenant().getId());
        logger.info("User '{}' (tenant {}) logged in", user.getUsername(), user.getTenant().getId());

        return ResponseEntity.ok(new LoginResponse(token, 10, user.getTenant().getCompanyName()));
    }

    // Returns the authenticated user's own profile, resolved from the JWT-backed security context
    @GetMapping("/profile")
    public ResponseEntity<ProfileResponse> getProfile(@AuthenticationPrincipal UserPrincipal principal) {
        User user = userRepository.findByUsername(principal.username())
                .orElseThrow(() -> new UnauthorizedException("This session's user account no longer exists"));

        return ResponseEntity.ok(new ProfileResponse(
                user.getUsername(),
                user.getEmail(),
                user.getTenant().getCompanyName(),
                user.getTenant().getId(),
                user.getRoles().stream().map(Role::getName).collect(Collectors.toSet())
        ));
    }

    // Stateless JWT: there is no server-side session to invalidate, this exists so the client has a
    // single, consistent endpoint to call when the user logs out (in addition to discarding the token)
    @PostMapping("/logout")
    public ResponseEntity<MessageResponse> logout(@AuthenticationPrincipal UserPrincipal principal) {
        logger.info("User '{}' logged out", principal.username());
        return ResponseEntity.ok(new MessageResponse("Logged out successfully"));
    }
}
