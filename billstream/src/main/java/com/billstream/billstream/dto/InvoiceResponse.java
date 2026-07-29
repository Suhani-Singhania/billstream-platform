package com.billstream.billstream.dto;

import com.billstream.billstream.models.Invoice;

import java.time.LocalDateTime;

public class InvoiceResponse {

    private final Long id;
    private final long totalRequests;
    private final double amountDue;
    private final String status;
    private final LocalDateTime generatedAt;

    public InvoiceResponse(Invoice source) {
        this.id = source.getId();
        this.totalRequests = source.getTotalRequests();
        this.amountDue = source.getAmountDue();
        this.status = source.getStatus();
        this.generatedAt = source.getGeneratedAt();
    }

    public Long getId() { return id; }
    public long getTotalRequests() { return totalRequests; }
    public double getAmountDue() { return amountDue; }
    public String getStatus() { return status; }
    public LocalDateTime getGeneratedAt() { return generatedAt; }
}
