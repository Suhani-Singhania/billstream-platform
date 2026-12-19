import { createApp } from './app';
import { config } from './config';
import { migrate } from './db/migrate';
import { pool } from './db/pool';
import { redis } from './lib/redis';
import { startScheduledJobs } from './jobs/monthlyInvoices';

async function main() {
  await migrate(); // idempotent: creates missing tables/indexes, seeds roles

  // Background jobs are opt-in: the BullMQ worker keeps a connection open and polls Redis, which
  // uses up request quota on free hosted Redis plans (e.g. Upstash free tier).
  const jobs = config.enableJobs ? await startScheduledJobs() : null;
  const server = createApp().listen(config.port, () => {
    console.info(`BillStream API listening on port ${config.port}`);
  });

  // Graceful shutdown: stop taking requests, finish in-flight ones, close connections.
  const shutdown = () => {
    console.info('Shutting down...');
    server.close(async () => {
      await jobs?.close();
      await Promise.allSettled([pool.end(), redis.quit()]);
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('Failed to start', err);
  process.exit(1);
});
