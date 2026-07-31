package com.billstream.billstream.controller;

import com.billstream.billstream.dto.AnalyticsResponse;
import com.billstream.billstream.security.UserPrincipal;
import com.billstream.billstream.service.UsageRecordService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/analytics")
public class AnalyticsController {

    private final UsageRecordService usageRecordService;

    public AnalyticsController(UsageRecordService usageRecordService) {
        this.usageRecordService = usageRecordService;
    }

    @GetMapping
    public ResponseEntity<AnalyticsResponse> getAnalyticsData(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(usageRecordService.getTenantAnalytics(principal.tenantId()));
    }
}
