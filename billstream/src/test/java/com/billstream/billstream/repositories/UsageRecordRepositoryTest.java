package com.billstream.billstream.repositories;

import com.billstream.billstream.models.ApiKey;
import com.billstream.billstream.models.Tenant;
import com.billstream.billstream.models.UsageRecord;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

// Exercises the JPQL aggregation queries (including a CAST(... AS date) grouping query) against real
// Postgres, since dialect differences here are exactly the kind of bug an in-memory substitute would hide.
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class UsageRecordRepositoryTest {

    @Autowired
    private TestEntityManager entityManager;

    @Autowired
    private UsageRecordRepository usageRecordRepository;

    private Tenant tenant;
    private ApiKey apiKey;

    private void seedTenantAndKey() {
        tenant = entityManager.persistFlushFind(new Tenant("Acme"));
        ApiKey key = new ApiKey();
        key.setTenant(tenant);
        key.setApiKey("bs_repo_test_key");
        key.setName("Repo Test Key");
        key.setActive(true);
        apiKey = entityManager.persistFlushFind(key);
    }

    private void recordUsage(String endpoint, String method, int statusCode) {
        entityManager.persist(new UsageRecord(tenant, apiKey, endpoint, method, statusCode));
    }

    @Test
    void countTotalRequestsByTenantId_countsOnlyThisTenantsRecords() {
        seedTenantAndKey();
        Tenant otherTenant = entityManager.persistFlushFind(new Tenant("Other Co"));
        ApiKey otherKey = new ApiKey();
        otherKey.setTenant(otherTenant);
        otherKey.setApiKey("bs_other_tenant_key");
        otherKey.setName("Other Tenant Key");
        otherKey.setActive(true);
        entityManager.persistFlushFind(otherKey);

        recordUsage("/api/dashboard", "GET", 200);
        recordUsage("/api/analytics", "GET", 200);
        entityManager.persist(new UsageRecord(otherTenant, otherKey, "/api/dashboard", "GET", 200));
        entityManager.flush();

        assertThat(usageRecordRepository.countTotalRequestsByTenantId(tenant.getId())).isEqualTo(2L);
        assertThat(usageRecordRepository.countTotalRequestsByTenantId(otherTenant.getId())).isEqualTo(1L);
    }

    @Test
    void countRequestsByEndpoint_groupsByEndpointWithinTheTenant() {
        seedTenantAndKey();
        recordUsage("/api/dashboard", "GET", 200);
        recordUsage("/api/dashboard", "GET", 200);
        recordUsage("/api/analytics", "GET", 200);
        entityManager.flush();

        Map<String, Long> byEndpoint = usageRecordRepository.countRequestsByEndpoint(tenant.getId()).stream()
                .collect(Collectors.toMap(row -> (String) row[0], row -> (Long) row[1]));

        assertThat(byEndpoint).containsEntry("/api/dashboard", 2L).containsEntry("/api/analytics", 1L);
    }

    @Test
    void countRequestsByStatusCode_groupsByExactStatusCode() {
        seedTenantAndKey();
        recordUsage("/api/dashboard", "GET", 200);
        recordUsage("/api/dashboard", "GET", 200);
        recordUsage("/api/dashboard", "GET", 404);
        entityManager.flush();

        Map<Integer, Long> byStatus = usageRecordRepository.countRequestsByStatusCode(tenant.getId()).stream()
                .collect(Collectors.toMap(row -> (Integer) row[0], row -> (Long) row[1]));

        assertThat(byStatus).containsEntry(200, 2L).containsEntry(404, 1L);
    }

    @Test
    void countRequestsByDay_groupsRecordsMadeTodayIntoASingleBucket() {
        seedTenantAndKey();
        recordUsage("/api/dashboard", "GET", 200);
        recordUsage("/api/dashboard", "GET", 200);
        entityManager.flush();

        List<Object[]> byDay = usageRecordRepository.countRequestsByDay(tenant.getId());

        assertThat(byDay).hasSize(1);
        assertThat((Long) byDay.get(0)[1]).isEqualTo(2L);
    }
}
