import { afterAll, beforeAll, beforeEach } from 'vitest';
import { migrate } from '../src/db/migrate';
import { pool } from '../src/db/pool';
import { redis } from '../src/lib/redis';

beforeAll(async () => {
  await migrate();
});

// Every test starts from an empty database and empty Redis, so tests can't affect each other.
beforeEach(async () => {
  await pool.query(
    'TRUNCATE usage_records, invoices, api_keys, user_roles, users, tenants RESTART IDENTITY CASCADE',
  );
  await redis.flushdb();
});

afterAll(async () => {
  await pool.end();
  await redis.quit();
});
