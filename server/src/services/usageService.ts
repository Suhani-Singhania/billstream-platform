import { pool } from '../db/pool';
import { redis } from '../lib/redis';
import { config } from '../config';
import { ConflictError } from '../lib/errors';

export interface InvoiceRow {
  id: number;
  totalRequests: number;
  amountDue: number;
  status: string;
  generatedAt: string;
}

const INVOICE_COLUMNS =
  'id, total_requests AS "totalRequests", amount_due AS "amountDue", status, generated_at AS "generatedAt"';

/** Logs one gateway request. Called after the response is sent, with the real status code. */
export async function recordUsage(
  tenantId: number, apiKeyId: number, endpoint: string, method: string, statusCode: number,
): Promise<void> {
  await pool.query(
    `INSERT INTO usage_records (tenant_id, api_key_id, endpoint, method, status_code, request_time)
     VALUES ($1, $2, $3, $4, $5, LOCALTIMESTAMP)`,
    [tenantId, apiKeyId, endpoint, method, statusCode],
  );
}

/**
 * Single source of truth for pricing, used by both the dashboard estimate and invoice generation.
 * Calculated in paise/cents (whole numbers) and only divided at the end, so floating-point
 * rounding can't drift the total (e.g. 0.1 + 0.2 != 0.3 in floats).
 */
export function calculateAmountDue(totalRequests: number): number {
  const billable = Math.max(0, totalRequests - config.freeRequestAllowance);
  const cents = Math.round(billable * config.pricePerRequest * 100);
  return cents / 100;
}

async function countRequests(tenantId: number): Promise<number> {
  const { rows } = await pool.query<{ total: number }>(
    'SELECT COUNT(*) AS total FROM usage_records WHERE tenant_id = $1',
    [tenantId],
  );
  return rows[0].total;
}

export async function getDashboardMetrics(tenantId: number) {
  const [totalRequests, keys] = await Promise.all([
    countRequests(tenantId),
    pool.query<{ count: number }>(
      'SELECT COUNT(*) AS count FROM api_keys WHERE tenant_id = $1 AND active = TRUE',
      [tenantId],
    ),
  ]);
  const quotaUsed = Math.min(100, Math.round((totalRequests / config.quotaLimit) * 100));
  return {
    activeApiKeys: keys.rows[0].count,
    totalRequests,
    monthlyBill: calculateAmountDue(totalRequests),
    quotaUsed,
    quotaLimit: config.quotaLimit,
  };
}

export async function getTenantAnalytics(tenantId: number) {
  // Three independent aggregate queries, run in parallel.
  const [endpoints, outcomes, timeline] = await Promise.all([
    pool.query<{ endpoint: string; count: number }>(
      `SELECT endpoint, COUNT(*) AS count FROM usage_records
        WHERE tenant_id = $1 GROUP BY endpoint`,
      [tenantId],
    ),
    // Success vs failure counted in ONE pass with conditional aggregation (FILTER)
    pool.query<{ success: number; failure: number }>(
      `SELECT COUNT(*) FILTER (WHERE status_code BETWEEN 200 AND 299)      AS success,
              COUNT(*) FILTER (WHERE status_code NOT BETWEEN 200 AND 299)  AS failure
         FROM usage_records WHERE tenant_id = $1`,
      [tenantId],
    ),
    pool.query<{ date: string; count: number }>(
      `SELECT to_char(request_time::date, 'YYYY-MM-DD') AS date, COUNT(*) AS count
         FROM usage_records WHERE tenant_id = $1
        GROUP BY request_time::date ORDER BY request_time::date`,
      [tenantId],
    ),
  ]);

  const topEndpoints: Record<string, number> = {};
  for (const row of endpoints.rows) topEndpoints[row.endpoint] = row.count;

  return {
    topEndpoints,
    successRequests: outcomes.rows[0].success,
    failureRequests: outcomes.rows[0].failure,
    timeline: timeline.rows,
  };
}

export async function getBillingHistory(tenantId: number): Promise<InvoiceRow[]> {
  const { rows } = await pool.query<InvoiceRow>(
    `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE tenant_id = $1 ORDER BY generated_at DESC`,
    [tenantId],
  );
  return rows;
}

async function createInvoice(tenantId: number): Promise<InvoiceRow> {
  const { rows: active } = await pool.query(
    'SELECT 1 FROM api_keys WHERE tenant_id = $1 AND active = TRUE LIMIT 1',
    [tenantId],
  );
  if (active.length === 0) {
    throw new ConflictError('Cannot generate an invoice: no active API key found for this tenant');
  }
  const totalRequests = await countRequests(tenantId);
  const { rows } = await pool.query<InvoiceRow>(
    `INSERT INTO invoices (tenant_id, total_requests, amount_due, status, generated_at)
     VALUES ($1, $2, $3, 'PENDING', LOCALTIMESTAMP)
     RETURNING ${INVOICE_COLUMNS}`,
    [tenantId, totalRequests, calculateAmountDue(totalRequests)],
  );
  console.info(`Generated invoice ${rows[0].id} for tenant ${tenantId}: ${totalRequests} requests`);
  return rows[0];
}

/**
 * Generates an invoice. If the client sends an Idempotency-Key header, a retry with the same key
 * (double click, network retry) returns the SAME invoice instead of billing twice - the same
 * technique payment APIs use. Keys are remembered in Redis (24 hours by default), scoped per tenant.
 */
export async function generateInvoice(
  tenantId: number, idempotencyKey?: string, ttlSeconds = 86_400,
): Promise<{ invoice: InvoiceRow; replayed: boolean }> {
  if (!idempotencyKey) return { invoice: await createInvoice(tenantId), replayed: false };

  const redisKey = `idempotency:invoice:${tenantId}:${idempotencyKey}`;
  // SET NX = "only set if not already set": exactly one request can claim this key.
  const claimed = await redis.set(redisKey, 'processing', 'EX', ttlSeconds, 'NX');

  if (!claimed) {
    const stored = await redis.get(redisKey);
    if (!stored || stored === 'processing') {
      throw new ConflictError('A request with this Idempotency-Key is still being processed');
    }
    const { rows } = await pool.query<InvoiceRow>(
      `SELECT ${INVOICE_COLUMNS} FROM invoices WHERE id = $1 AND tenant_id = $2`,
      [Number(stored), tenantId],
    );
    return { invoice: rows[0], replayed: true };
  }

  try {
    const invoice = await createInvoice(tenantId);
    await redis.set(redisKey, String(invoice.id), 'EX', ttlSeconds);
    return { invoice, replayed: false };
  } catch (err) {
    await redis.del(redisKey); // failed attempt must not block a retry
    throw err;
  }
}

export interface UsageRow {
  id: number;
  endpoint: string;
  method: string;
  statusCode: number;
  requestTime: string;
}

/**
 * Request log with KEYSET (cursor) pagination: "give me the next `limit` rows older than id X".
 * Unlike OFFSET, the database jumps straight to the cursor using the (tenant_id, id DESC) index, so
 * page 1000 is as fast as page 1, and rows inserted while paging can't shift or duplicate results.
 */
export async function listUsage(
  tenantId: number, limit: number, cursor?: number,
): Promise<{ items: UsageRow[]; nextCursor: number | null }> {
  const { rows } = await pool.query<UsageRow>(
    `SELECT id, endpoint, method, status_code AS "statusCode", request_time AS "requestTime"
       FROM usage_records
      WHERE tenant_id = $1 AND ($2::bigint IS NULL OR id < $2)
      ORDER BY id DESC
      LIMIT $3`,
    [tenantId, cursor ?? null, limit + 1], // fetch one extra row to know if another page exists
  );
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
