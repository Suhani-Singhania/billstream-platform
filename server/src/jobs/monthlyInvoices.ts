import { Queue, Worker, type Job } from 'bullmq';
import { config } from '../config';
import { pool } from '../db/pool';
import { generateInvoice } from '../services/usageService';

// Background job: on the 1st of every month, close out the billing cycle for every tenant.
//
// Why a queue (BullMQ on Redis) instead of a plain setInterval:
//  - the schedule lives in Redis, so it survives restarts and only fires once even with 2+ servers
//  - a failed run is retried automatically with exponential backoff (5s, 10s, 20s, ...)
//  - jobs and failures are visible and inspectable in Redis
//
// Retries are only safe because each tenant's invoice uses the Idempotency-Key "monthly-YYYY-MM":
// if the job crashes halfway and runs again, tenants already billed this month are NOT billed twice.

export const QUEUE_NAME = 'billing';
const JOB_NAME = 'monthly-invoices';
const SCHEDULER_ID = 'monthly-invoices-schedule';
const FORTY_DAYS = 40 * 24 * 60 * 60; // idempotency window covering the whole month

const connection = () => ({ url: config.redisUrl, maxRetriesPerRequest: null });

export interface MonthlyRunResult {
  period: string;
  created: number;
  skipped: number;
  failed: number;
}

/** The actual work. Exported separately so it can be tested without a queue. */
export async function runMonthlyInvoices(period: string): Promise<MonthlyRunResult> {
  const { rows: tenants } = await pool.query<{ id: number }>(
    `SELECT DISTINCT t.id FROM tenants t
       JOIN api_keys k ON k.tenant_id = t.id AND k.active = TRUE
      WHERE t.is_active = TRUE
      ORDER BY t.id`,
  );

  const result: MonthlyRunResult = { period, created: 0, skipped: 0, failed: 0 };
  for (const { id } of tenants) {
    try {
      const { replayed } = await generateInvoice(id, `monthly-${period}`, FORTY_DAYS);
      if (replayed) result.skipped += 1;
      else result.created += 1;
    } catch (err) {
      result.failed += 1;
      console.error(`Monthly invoice failed for tenant ${id}`, err);
    }
  }
  // If any tenant failed, throw so BullMQ retries the job. Already-billed tenants are skipped.
  if (result.failed > 0) throw new Error(`${result.failed} tenant(s) failed for ${period}`);
  return result;
}

/** The billing period a run belongs to: the month that just ended, e.g. run on 1 Feb -> "2027-01". */
export function previousMonth(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function createBillingQueue() {
  return new Queue(QUEUE_NAME, {
    connection: connection(),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: 50,
      removeOnFail: 100,
    },
  });
}

export function createBillingWorker() {
  const worker = new Worker(
    QUEUE_NAME,
    async (job: Job<{ period?: string }>) => {
      const period = job.data.period ?? previousMonth();
      const result = await runMonthlyInvoices(period);
      console.info(`Monthly invoices for ${period}: ${JSON.stringify(result)}`);
      return result;
    },
    { connection: connection(), concurrency: 1 },
  );
  worker.on('failed', (job, err) =>
    console.error(`Job ${job?.id} failed (attempt ${job?.attemptsMade}): ${err.message}`),
  );
  return worker;
}

/** Registers the schedule (00:05 UTC on the 1st of each month) and starts a worker. */
export async function startScheduledJobs() {
  const queue = createBillingQueue();
  await queue.upsertJobScheduler(SCHEDULER_ID, { pattern: '5 0 1 * *', tz: 'UTC' }, { name: JOB_NAME });
  const worker = createBillingWorker();
  console.info('Scheduled job registered: monthly invoices at 00:05 UTC on the 1st');
  return {
    queue,
    worker,
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
