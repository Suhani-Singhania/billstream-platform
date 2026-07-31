package com.billstream.billstream.dto;

import java.util.List;
import java.util.Map;

// Typed shape for GET /api/analytics, replacing an untyped Map<String,Object>.
public record AnalyticsResponse(
        Map<String, Long> topEndpoints,
        long successRequests,
        long failureRequests,
        List<AnalyticsTimelinePoint> timeline
) {
}
