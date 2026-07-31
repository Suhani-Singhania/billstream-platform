package com.billstream.billstream.service;

import com.billstream.billstream.dto.AnalyticsResponse;
import com.billstream.billstream.dto.AnalyticsTimelinePoint;
import com.billstream.billstream.dto.DashboardMetricsResponse;
import com.billstream.billstream.exception.ConflictException;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Invoice;
import com.billstream.billstream.models.UsageRecord;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.InvoiceRepository;
import com.billstream.billstream.repositories.UsageRecordRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class UsageRecordService {

    private static final Logger logger = LoggerFactory.getLogger(UsageRecordService.class);

    // Tier pricing strategy (Phase 8): first FREE_REQUEST_ALLOWANCE requests per cycle are free, then
    // PRICE_PER_REQUEST per request beyond that. Single source of truth - both the dashboard's running
    // total and actual invoice generation must agree on this math, so it lives in one place.
    private static final long FREE_REQUEST_ALLOWANCE = 1000;
    private static final double PRICE_PER_REQUEST = 0.001;

    // Soft usage-quota threshold shown to the user as a percentage-used gauge (not a hard cutoff).
    private static final long QUOTA_LIMIT = 10_000;

    private final UsageRecordRepository usageRecordRepository;
    private final ApiKeyRepository apiKeyRepository;
    private final InvoiceRepository invoiceRepository;

    public UsageRecordService(UsageRecordRepository usageRecordRepository,
                               ApiKeyRepository apiKeyRepository,
                               InvoiceRepository invoiceRepository) {
        this.usageRecordRepository = usageRecordRepository;
        this.apiKeyRepository = apiKeyRepository;
        this.invoiceRepository = invoiceRepository;
    }

    // 1. Core Engine: Log every incoming third-party API request for billing computation
    public void recordUsage(ApiKey apiKey, String endpoint, String method, int statusCode) {
        UsageRecord record = new UsageRecord(
                apiKey.getTenant(),
                apiKey,
                endpoint,
                method,
                statusCode
        );
        usageRecordRepository.save(record);
    }

    // Shared pricing calculation used by both the live dashboard estimate and actual invoice generation,
    // so the two can never silently drift apart.
    private double calculateAmountDue(long totalRequests) {
        if (totalRequests <= FREE_REQUEST_ALLOWANCE) {
            return 0.0;
        }
        double amount = (totalRequests - FREE_REQUEST_ALLOWANCE) * PRICE_PER_REQUEST;
        return Math.round(amount * 100.0) / 100.0;
    }

    // 2. Aggregate Data: Fetch metrics for a specific tenant's dashboard with absolute isolation
    public DashboardMetricsResponse getDashboardMetrics(Long tenantId) {
        long totalRequests = usageRecordRepository.countTotalRequestsByTenantId(tenantId);
        long activeKeysCount = apiKeyRepository.findByTenantIdAndActiveTrue(tenantId).size();

        double monthlyBill = calculateAmountDue(totalRequests);

        double quotaUsedPercentage = ((double) totalRequests / QUOTA_LIMIT) * 100;
        if (quotaUsedPercentage > 100) quotaUsedPercentage = 100.0;

        return new DashboardMetricsResponse(
                activeKeysCount,
                totalRequests,
                monthlyBill,
                Math.round(quotaUsedPercentage),
                QUOTA_LIMIT
        );
    }

    // 3. Phase 5 Analytics: Generates structured trend charts for the frontend graphs
    public AnalyticsResponse getTenantAnalytics(Long tenantId) {
        // 1. Process Endpoint Distribution Breakdown
        List<Object[]> endpointData = usageRecordRepository.countRequestsByEndpoint(tenantId);
        Map<String, Long> endpoints = new HashMap<>();
        for (Object[] row : endpointData) {
            endpoints.put((String) row[0], (Long) row[1]);
        }

        // 2. Process Success (2xx) vs Failure (4xx/5xx) Distribution
        List<Object[]> statusData = usageRecordRepository.countRequestsByStatusCode(tenantId);
        long successCount = 0;
        long failureCount = 0;
        for (Object[] row : statusData) {
            int statusCode = (int) row[0];
            long count = (Long) row[1];
            if (statusCode >= 200 && statusCode < 300) {
                successCount += count;
            } else {
                failureCount += count;
            }
        }

        // 3. Process Daily Time-Series Timeline Data
        List<Object[]> dailyData = usageRecordRepository.countRequestsByDay(tenantId);
        List<AnalyticsTimelinePoint> timeline = new ArrayList<>();
        for (Object[] row : dailyData) {
            timeline.add(new AnalyticsTimelinePoint(row[0].toString(), (Long) row[1]));
        }

        return new AnalyticsResponse(endpoints, successCount, failureCount, timeline);
    }

    // 4. Phase 8 Billing Engine: Dynamically computes usage amounts and saves historical records
    public Invoice generateMonthlyInvoice(Long tenantId) {
        long totalRequests = usageRecordRepository.countTotalRequestsByTenantId(tenantId);
        double amountDue = calculateAmountDue(totalRequests);

        // Fetch context verification from an active assigned key block
        ApiKey keyContext = apiKeyRepository.findByTenantIdAndActiveTrue(tenantId)
                .stream().findFirst()
                .orElseThrow(() -> new ConflictException(
                        "Cannot generate an invoice: no active API key found for this tenant"));

        Invoice invoice = new Invoice(keyContext.getTenant(), totalRequests, amountDue);
        Invoice saved = invoiceRepository.save(invoice);
        logger.info("Generated invoice {} for tenant {}: {} requests, ${}",
                saved.getId(), tenantId, totalRequests, amountDue);
        return saved;
    }

    // 5. Secure Context Filtering: Fetches structural invoices bounded strictly by tenant isolation bounds
    public List<Invoice> getBillingHistory(Long tenantId) {
        return invoiceRepository.findByTenantIdOrderByGeneratedAtDesc(tenantId);
    }
}
