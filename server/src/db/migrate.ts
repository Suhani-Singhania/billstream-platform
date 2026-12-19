import fs from 'node:fs';
import path from 'node:path';
import { pool } from './pool';

// Applies schema.sql. Safe to run on every boot: every statement is idempotent.
export async function migrate(): Promise<void> {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
}

if (require.main === module) {
  migrate()
    .then(() => {
      console.log('Schema is up to date');
      return pool.end();
    })
    .catch((err) => {
      console.error('Migration failed', err);
      process.exit(1);
    });
}
