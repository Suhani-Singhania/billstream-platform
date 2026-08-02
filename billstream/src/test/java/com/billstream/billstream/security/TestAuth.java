package com.billstream.billstream.security;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.util.Collections;

// Builds a MockMvc request post-processor that authenticates as the given user, exactly the way
// JwtAuthenticationFilter does for a real request - so controller tests exercise the same
// @AuthenticationPrincipal UserPrincipal wiring production traffic goes through.
public final class TestAuth {

    private TestAuth() {
    }

    public static RequestPostProcessor as(String username, Long tenantId) {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                new UserPrincipal(username, tenantId), null,
                Collections.singletonList(new SimpleGrantedAuthority("ROLE_USER")));
        return SecurityMockMvcRequestPostProcessors.authentication(authentication);
    }
}
