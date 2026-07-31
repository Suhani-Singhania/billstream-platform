package com.billstream.billstream.dto;

// Typed shape for GET /api/dashboard, replacing an untyped Map<String,Object> so field names/types
// are compiler-checked instead of stringly-typed.
public record DashboardMetricsResponse(
        long activeApiKeys,
        long totalRequests,
        double monthlyBill,
        double quotaUsed,
        long quotaLimit
) {
}
