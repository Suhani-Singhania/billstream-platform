package com.billstream.billstream.security;

import java.security.Principal;

// The authenticated identity attached to the SecurityContext for JWT-authenticated requests.
// Carries exactly what's in the token (username + tenantId) so controllers that only need tenant
// scoping (dashboard, analytics, billing, api keys) never have to hit the database to resolve it.
//
// Implements Principal so Authentication#getName() keeps returning the plain username - existing code
// that calls auth.getName() (e.g. AuthController) continues to work unchanged.
public record UserPrincipal(String username, Long tenantId) implements Principal {
    @Override
    public String getName() {
        return username;
    }
}
