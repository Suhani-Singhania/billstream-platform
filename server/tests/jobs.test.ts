import { describe, expect, it } from 'vitest';
import { QueueEvents } from 'bullmq';
import { api, newTenant } from './helpers';
import { pool } from '../src/db/pool';
import {
  createBillingQueue, createBillingWorker, previousMonth, QUEUE_NAME, runMonthlyInvoices,
} from '../src/jobs/monthlyInvoices';

const invoiceCount = async () =>
  (await pool.query<{ c: number }>('SELECT COUNT(*) AS c FROM invoices')).rows[0].c;

describe('monthly invoice job', () => {
  it('bills every tenant with an active key exactly once per period, even if re-run', async () => {
    await newTenant('A');
    await newTenant('B');
    const noKeys = await newTenant('C');
    const keys = await api().get('/api/apikeys').set(noKeys.auth);
    await api().delete(`/api/apikeys/${keys.body[0].id}`).set(noKeys.auth).expect(200);

    const first = await runMonthlyInvoices('2027-01');
    expect(first).toEqual({ period: '2027-01', created: 2, skipped: 0, failed: 0 });

    // Simulates a crash + BullMQ retry: nobody is billed twice for the same month
    const rerun = await runMonthlyInvoices('2027-01');
    expect(rerun).toEqual({ period: '2027-01', created: 0, skipped: 2, failed: 0 });
    expect(await invoiceCount()).toBe(2);

    // A new month is billed again
    const next = await runMonthlyInvoices('2027-02');
    expect(next.created).toBe(2);
    expect(await invoiceCount()).toBe(4);
  });

  it('computes the period as the month that just ended', () => {
    expect(previousMonth(new Date('2027-02-01T00:05:00Z'))).toBe('2027-01');
    expect(previousMonth(new Date('2027-01-01T00:05:00Z'))).toBe('2026-12');
  });

  it('runs end-to-end through a real BullMQ queue and worker', async () => {
    await newTenant('A');
    const queue = createBillingQueue();
    const worker = createBillingWorker();
    const events = new QueueEvents(QUEUE_NAME, { connection: { url: process.env.REDIS_URL } });
    await events.waitUntilReady();
    try {
      const job = await queue.add('monthly-invoices', { period: '2027-03' });
      const result = await job.waitUntilFinished(events, 15_000);
      expect(result).toEqual({ period: '2027-03', created: 1, skipped: 0, failed: 0 });
      expect(await invoiceCount()).toBe(1);
    } finally {
      await worker.close();
      await queue.close();
      await events.close();
    }
  });
});
