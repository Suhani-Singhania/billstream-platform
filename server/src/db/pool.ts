import { Pool, PoolClient, types } from 'pg';
import { config } from '../config';

// Columns are `timestamp without time zone` (same as the Spring/Hibernate schema). Return them as
// ISO-style strings ("2026-12-19T11:57:00.123456") so API responses look exactly like before.
types.setTypeParser(1114, (value) => value.replace(' ', 'T'));
// COUNT(*) and BIGINT come back as strings by default; our counts fit safely in a JS number.
types.setTypeParser(20, (value) => Number(value));

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

// Runs `fn` inside a single database transaction: COMMIT if it succeeds, ROLLBACK if it throws.
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
