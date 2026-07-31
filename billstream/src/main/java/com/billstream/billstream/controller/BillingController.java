package com.billstream.billstream.controller;

import com.billstream.billstream.dto.InvoiceResponse;
import com.billstream.billstream.models.Invoice;
import com.billstream.billstream.security.UserPrincipal;
import com.billstream.billstream.service.UsageRecordService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/billing")
public class BillingController {

    private final UsageRecordService usageRecordService;

    public BillingController(UsageRecordService usageRecordService) {
        this.usageRecordService = usageRecordService;
    }

    // 1. Fetch all historical invoices securely bounded by Tenant Isolation
    @GetMapping("/invoices")
    public ResponseEntity<List<InvoiceResponse>> getInvoices(@AuthenticationPrincipal UserPrincipal principal) {
        List<InvoiceResponse> history = usageRecordService.getBillingHistory(principal.tenantId()).stream()
                .map(InvoiceResponse::new)
                .collect(Collectors.toList());
        return ResponseEntity.ok(history);
    }

    // 2. On-demand endpoint to close out a cycle and compute the current amount due
    @PostMapping("/invoices/generate")
    public ResponseEntity<InvoiceResponse> triggerInvoiceGeneration(@AuthenticationPrincipal UserPrincipal principal) {
        Invoice generatedInvoice = usageRecordService.generateMonthlyInvoice(principal.tenantId());
        return ResponseEntity.status(HttpStatus.CREATED).body(new InvoiceResponse(generatedInvoice));
    }
}
