package com.billstream.billstream.controller;

import com.billstream.billstream.dto.DashboardMetricsResponse;
import com.billstream.billstream.security.UserPrincipal;
import com.billstream.billstream.service.UsageRecordService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final UsageRecordService usageRecordService;

    public DashboardController(UsageRecordService usageRecordService) {
        this.usageRecordService = usageRecordService;
    }

    @GetMapping
    public ResponseEntity<DashboardMetricsResponse> getDashboardData(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(usageRecordService.getDashboardMetrics(principal.tenantId()));
    }
}
