import { describe, expect, it } from 'vitest';
import { api, newTenant } from './helpers';
import { pool } from '../src/db/pool';
import { calculateAmountDue } from '../src/services/usageService';

/** Inserts N fake usage rows for a tenant directly (fast way to simulate traffic). */
async function seedUsage(tenantId: number, count: number, statusCode = 200, endpoint = '/api/dashboard') {
  await pool.query(
    `INSERT INTO usage_records (tenant_id, api_key_id, endpoint, method, status_code, request_time)
     SELECT $1, (SELECT id FROM api_keys WHERE tenant_id = $1 LIMIT 1), $2, 'GET', $3, LOCALTIMESTAMP
       FROM generate_series(1, $4)`,
    [tenantId, endpoint, statusCode, count],
  );
}

async function tenantIdOf(token: { auth: Record<string, string> }) {
  return (await api().get('/api/auth/profile').set(token.auth)).body.tenantId as number;
}

describe('pricing', () => {
  it('first 1000 requests are free, then 0.001 each, rounded to 2 decimals', () => {
    expect(calculateAmountDue(0)).toBe(0);
    expect(calculateAmountDue(1000)).toBe(0);
    expect(calculateAmountDue(1001)).toBe(0);
    expect(calculateAmountDue(1005)).toBe(0.01);
    expect(calculateAmountDue(2500)).toBe(1.5);
    expect(calculateAmountDue(11_000)).toBe(10);
  });
});

describe('usage logging via the API-key gateway', () => {
  it('records each request with its real final status code', async () => {
    const t = await newTenant();
    await api().get('/api/dashboard').set('X-API-KEY', t.apiKey).expect(200);
    await api().get('/api/no-such-route').set('X-API-KEY', t.apiKey).expect(404);
    await new Promise((r) => setTimeout(r, 100)); // usage is written after the response finishes

    const { rows } = await pool.query(
      'SELECT endpoint, method, status_code FROM usage_records ORDER BY id',
    );
    expect(rows).toEqual([
      { endpoint: '/api/dashboard', method: 'GET', status_code: 200 },
      { endpoint: '/api/no-such-route', method: 'GET', status_code: 404 },
    ]);
  });

  it('JWT (human) requests are not billed as usage', async () => {
    const t = await newTenant();
    await api().get('/api/dashboard').set(t.auth).expect(200);
    const { rows } = await pool.query('SELECT COUNT(*) AS c FROM usage_records');
    expect(rows[0].c).toBe(0);
  });

  it('rate limit: exactly 100 of 120 simultaneous requests get through, rest get 429', async () => {
    const t = await newTenant();
    const results = await Promise.all(
      Array.from({ length: 120 }, () => api().get('/api/dashboard').set('X-API-KEY', t.apiKey)),
    );
    const ok = results.filter((r) => r.status === 200).length;
    const limited = results.filter((r) => r.status === 429).length;
    // Atomic Lua token bucket: concurrency cannot let extra requests slip through.
    expect(ok).toBe(100);
    expect(limited).toBe(20);
    await new Promise((r) => setTimeout(r, 200));
    const { rows } = await pool.query('SELECT COUNT(*) AS c FROM usage_records WHERE status_code = 429');
    expect(rows[0].c).toBe(20);
  });
});

describe('dashboard and analytics', () => {
  it('computes dashboard metrics', async () => {
    const t = await newTenant();
    await seedUsage(await tenantIdOf(t), 2500);
    const res = await api().get('/api/dashboard').set(t.auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      activeApiKeys: 1, totalRequests: 2500, monthlyBill: 1.5, quotaUsed: 25, quotaLimit: 10000,
    });
  });

  it('caps quota at 100%', async () => {
    const t = await newTenant();
    await seedUsage(await tenantIdOf(t), 12_000);
    const res = await api().get('/api/dashboard').set(t.auth);
    expect(res.body.quotaUsed).toBe(100);
  });

  it('returns endpoint breakdown, success/failure split and daily timeline', async () => {
    const t = await newTenant();
    const id = await tenantIdOf(t);
    await seedUsage(id, 3, 200, '/api/dashboard');
    await seedUsage(id, 2, 500, '/api/analytics');
    await seedUsage(id, 1, 404, '/api/analytics');

    const res = await api().get('/api/analytics').set(t.auth);
    expect(res.status).toBe(200);
    expect(res.body.topEndpoints).toEqual({ '/api/dashboard': 3, '/api/analytics': 3 });
    expect(res.body.successRequests).toBe(3);
    expect(res.body.failureRequests).toBe(3);
    expect(res.body.timeline).toHaveLength(1);
    expect(res.body.timeline[0]).toEqual({ date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), count: 6 });
  });

  it("tenant isolation: one tenant's usage never appears in another's dashboard", async () => {
    const a = await newTenant('A');
    const b = await newTenant('B');
    await seedUsage(await tenantIdOf(a), 50);
    const res = await api().get('/api/dashboard').set(b.auth);
    expect(res.body.totalRequests).toBe(0);
  });
});

describe('billing', () => {
  it('generates an invoice and lists history newest first', async () => {
    const t = await newTenant();
    await seedUsage(await tenantIdOf(t), 2000);
    const first = await api().post('/api/billing/invoices/generate').set(t.auth);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ totalRequests: 2000, amountDue: 1, status: 'PENDING' });

    const second = await api().post('/api/billing/invoices/generate').set(t.auth);
    const history = await api().get('/api/billing/invoices').set(t.auth);
    expect(history.body.map((i: { id: number }) => i.id)).toEqual([second.body.id, first.body.id]);
  });

  it('idempotency: retrying with the same Idempotency-Key does not bill twice', async () => {
    const t = await newTenant();
    const headers = { ...t.auth, 'Idempotency-Key': 'retry-abc-123' };
    const first = await api().post('/api/billing/invoices/generate').set(headers);
    const retry = await api().post('/api/billing/invoices/generate').set(headers);
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body.id).toBe(first.body.id);

    const history = await api().get('/api/billing/invoices').set(t.auth);
    expect(history.body).toHaveLength(1);
  });

  it('returns 409 when the tenant has no active API key', async () => {
    const t = await newTenant();
    const keys = await api().get('/api/apikeys').set(t.auth);
    await api().delete(`/api/apikeys/${keys.body[0].id}`).set(t.auth).expect(200);
    const res = await api().post('/api/billing/invoices/generate').set(t.auth);
    expect(res.status).toBe(409);
  });

  it('least privilege: an API key can read invoices but not generate them', async () => {
    const t = await newTenant();
    await api().get('/api/billing/invoices').set('X-API-KEY', t.apiKey).expect(200);
    await api().post('/api/billing/invoices/generate').set('X-API-KEY', t.apiKey).expect(403);
  });

  it("tenant isolation: cannot see another tenant's invoices", async () => {
    const a = await newTenant('A');
    const b = await newTenant('B');
    await api().post('/api/billing/invoices/generate').set(a.auth).expect(201);
    const res = await api().get('/api/billing/invoices').set(b.auth);
    expect(res.body).toEqual([]);
  });
});

describe('routing and health', () => {
  it('health check reports UP', async () => {
    const res = await api().get('/actuator/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'UP' });
  });

  it('unknown route: 401 when unauthenticated, 404 when authenticated', async () => {
    await api().get('/api/secret-admin').expect(401);
    const t = await newTenant();
    const res = await api().get('/api/secret-admin').set(t.auth);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('CORS allows the configured frontend origin only', async () => {
    const ok = await api().options('/api/dashboard')
      .set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'GET');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const bad = await api().options('/api/dashboard')
      .set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('request log (keyset pagination)', () => {
  it('pages through usage newest-first with a cursor, without gaps or duplicates', async () => {
    const t = await newTenant();
    await seedUsage(await tenantIdOf(t), 45);

    const seen: number[] = [];
    let cursor: number | null = null;
    let pages = 0;
    do {
      const url: string = cursor ? `/api/usage?limit=20&cursor=${cursor}` : '/api/usage?limit=20';
      const res = await api().get(url).set(t.auth);
      expect(res.status).toBe(200);
      seen.push(...res.body.items.map((i: { id: number }) => i.id));
      cursor = res.body.nextCursor;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(3); // 20 + 20 + 5
    expect(seen).toHaveLength(45);
    expect(new Set(seen).size).toBe(45);
    expect([...seen].sort((a, b) => b - a)).toEqual(seen); // strictly newest first
  });

  it('returns the item shape and validates the query', async () => {
    const t = await newTenant();
    await seedUsage(await tenantIdOf(t), 1, 201, '/api/x');
    const res = await api().get('/api/usage').set(t.auth);
    expect(res.body.items[0]).toEqual({
      id: expect.any(Number), endpoint: '/api/x', method: 'GET', statusCode: 201,
      requestTime: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(res.body.nextCursor).toBeNull();
    await api().get('/api/usage?limit=500').set(t.auth).expect(400);
  });

  it("tenant isolation: never returns another tenant's requests", async () => {
    const a = await newTenant('A');
    const b = await newTenant('B');
    await seedUsage(await tenantIdOf(a), 5);
    const res = await api().get('/api/usage').set(b.auth);
    expect(res.body.items).toEqual([]);
  });
});
