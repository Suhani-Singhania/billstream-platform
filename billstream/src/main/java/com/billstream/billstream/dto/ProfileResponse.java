package com.billstream.billstream.dto;

import java.util.Set;

public record ProfileResponse(
        String username,
        String email,
        String companyName,
        Long tenantId,
        Set<String> roles
) {
}
