package com.billstream.billstream.service;

import com.billstream.billstream.dto.AnalyticsResponse;
import com.billstream.billstream.dto.DashboardMetricsResponse;
import com.billstream.billstream.exception.ConflictException;
import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Invoice;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.repositories.ApiKeyRepository;
import com.billstream.billstream.repositories.InvoiceRepository;
import com.billstream.billstream.repositories.UsageRecordRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.sql.Date;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UsageRecordServiceTest {

    @Mock
    private UsageRecordRepository usageRecordRepository;
    @Mock
    private ApiKeyRepository apiKeyRepository;
    @Mock
    private InvoiceRepository invoiceRepository;

    private UsageRecordService service;

    @BeforeEach
    void setUp() {
        service = new UsageRecordService(usageRecordRepository, apiKeyRepository, invoiceRepository);
    }

    @Test
    void getDashboardMetrics_withinFreeAllowance_billsNothing() {
        when(usageRecordRepository.countTotalRequestsByTenantId(1L)).thenReturn(500L);
        when(apiKeyRepository.findByTenantIdAndActiveTrue(1L)).thenReturn(List.of(new ApiKey()));

        DashboardMetricsResponse metrics = service.getDashboardMetrics(1L);

        assertThat(metrics.totalRequests()).isEqualTo(500L);
        assertThat(metrics.monthlyBill()).isEqualTo(0.0);
        assertThat(metrics.activeApiKeys()).isEqualTo(1L);
        assertThat(metrics.quotaLimit()).isEqualTo(10_000L);
    }

    @Test
    void getDashboardMetrics_beyondFreeAllowance_billsForTheOverage() {
        when(usageRecordRepository.countTotalRequestsByTenantId(1L)).thenReturn(1_500L);
        when(apiKeyRepository.findByTenantIdAndActiveTrue(1L)).thenReturn(Collections.emptyList());

        DashboardMetricsResponse metrics = service.getDashboardMetrics(1L);

        // 500 requests over the 1000-free allowance, at $0.001/request = $0.50
        assertThat(metrics.monthlyBill()).isEqualTo(0.5);
    }

    @Test
    void getDashboardMetrics_quotaUsedIsCappedAt100Percent() {
        when(usageRecordRepository.countTotalRequestsByTenantId(1L)).thenReturn(50_000L);
        when(apiKeyRepository.findByTenantIdAndActiveTrue(1L)).thenReturn(Collections.emptyList());

        DashboardMetricsResponse metrics = service.getDashboardMetrics(1L);

        assertThat(metrics.quotaUsed()).isEqualTo(100.0);
    }

    @Test
    void getTenantAnalytics_splitsStatusCodesIntoSuccessAndFailureBuckets() {
        when(usageRecordRepository.countRequestsByEndpoint(1L))
                .thenReturn(List.<Object[]>of(new Object[]{"/api/dashboard", 3L}));
        when(usageRecordRepository.countRequestsByStatusCode(1L))
                .thenReturn(List.<Object[]>of(
                        new Object[]{200, 5L},
                        new Object[]{201, 1L},
                        new Object[]{404, 2L},
                        new Object[]{500, 1L}
                ));
        when(usageRecordRepository.countRequestsByDay(1L))
                .thenReturn(List.<Object[]>of(new Object[]{Date.valueOf("2026-01-01"), 6L}));

        AnalyticsResponse analytics = service.getTenantAnalytics(1L);

        assertThat(analytics.successRequests()).isEqualTo(6L); // 5 (200s) + 1 (201)
        assertThat(analytics.failureRequests()).isEqualTo(3L); // 2 (404s) + 1 (500)
        assertThat(analytics.topEndpoints()).containsEntry("/api/dashboard", 3L);
        assertThat(analytics.timeline()).hasSize(1);
        assertThat(analytics.timeline().get(0).count()).isEqualTo(6L);
    }

    @Test
    void generateMonthlyInvoice_throwsConflictWhenTenantHasNoActiveKey() {
        when(usageRecordRepository.countTotalRequestsByTenantId(1L)).thenReturn(2_000L);
        when(apiKeyRepository.findByTenantIdAndActiveTrue(1L)).thenReturn(Collections.emptyList());

        assertThatThrownBy(() -> service.generateMonthlyInvoice(1L))
                .isInstanceOf(ConflictException.class);

        verify(invoiceRepository, never()).save(any());
    }

    @Test
    void generateMonthlyInvoice_computesTheSameAmountAsTheDashboardEstimate() {
        // Regression guard for the DRY fix: both code paths must agree, since they now share
        // calculateAmountDue() instead of duplicating the pricing formula.
        Tenant tenant = new Tenant("Acme");
        ApiKey activeKey = new ApiKey();
        activeKey.setTenant(tenant);

        when(usageRecordRepository.countTotalRequestsByTenantId(1L)).thenReturn(3_000L);
        when(apiKeyRepository.findByTenantIdAndActiveTrue(1L)).thenReturn(List.of(activeKey));
        when(invoiceRepository.save(any(Invoice.class))).thenAnswer(inv -> inv.getArgument(0));

        DashboardMetricsResponse dashboard = service.getDashboardMetrics(1L);
        Invoice invoice = service.generateMonthlyInvoice(1L);

        assertThat(invoice.getAmountDue()).isEqualTo(dashboard.monthlyBill());
        assertThat(invoice.getTotalRequests()).isEqualTo(3_000L);

        ArgumentCaptor<Invoice> captor = ArgumentCaptor.forClass(Invoice.class);
        verify(invoiceRepository).save(captor.capture());
        assertThat(captor.getValue().getTenant()).isSameAs(tenant);
    }

    @Test
    void getBillingHistory_delegatesToTheOrderedRepositoryQuery() {
        Invoice invoice = new Invoice();
        when(invoiceRepository.findByTenantIdOrderByGeneratedAtDesc(1L)).thenReturn(List.of(invoice));

        assertThat(service.getBillingHistory(1L)).containsExactly(invoice);
    }
}
