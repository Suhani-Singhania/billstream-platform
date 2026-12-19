import crypto from 'node:crypto';
import { pool } from '../db/pool';
import { NotFoundError } from '../lib/errors';

type Queryable = { query: typeof pool.query };

export interface ApiKeyRow {
  id: number;
  apiKey: string;
  name: string;
  active: boolean;
  createdAt: string;
}

const COLUMNS = 'id, api_key AS "apiKey", name, active, created_at AS "createdAt"';

/** Random, URL-safe key with a recognisable prefix: bs_ + 24 random bytes. */
export function generateApiKeyString(): string {
  return 'bs_' + crypto.randomBytes(24).toString('base64url');
}

/** Finds an ACTIVE key and its tenant. Inactive/unknown keys return null. */
export async function findActiveKey(apiKey: string) {
  const { rows } = await pool.query<{ id: number; tenantId: number; companyName: string }>(
    `SELECT k.id, k.tenant_id AS "tenantId", t.company_name AS "companyName"
       FROM api_keys k JOIN tenants t ON t.id = k.tenant_id
      WHERE k.api_key = $1 AND k.active = TRUE`,
    [apiKey],
  );
  return rows[0] ?? null;
}

export async function listForTenant(tenantId: number): Promise<ApiKeyRow[]> {
  const { rows } = await pool.query<ApiKeyRow>(
    `SELECT ${COLUMNS} FROM api_keys WHERE tenant_id = $1 ORDER BY created_at DESC`,
    [tenantId],
  );
  return rows;
}

/** Creates a key. Accepts a transaction client so registration can create user + key atomically. */
export async function createKey(tenantId: number, name: string, db: Queryable = pool): Promise<ApiKeyRow> {
  const { rows } = await db.query<ApiKeyRow>(
    `INSERT INTO api_keys (api_key, name, active, tenant_id, created_at)
     VALUES ($1, $2, TRUE, $3, LOCALTIMESTAMP)
     RETURNING ${COLUMNS}`,
    [generateApiKeyString(), name, tenantId],
  );
  return rows[0];
}

/**
 * Soft-revokes a key. The WHERE clause includes tenant_id, so a tenant can never revoke another
 * tenant's key - it simply matches zero rows and gets a 404 (no hint that the key exists).
 */
export async function revoke(tenantId: number, keyId: number): Promise<ApiKeyRow> {
  const { rows } = await pool.query<ApiKeyRow>(
    `UPDATE api_keys SET active = FALSE
      WHERE id = $1 AND tenant_id = $2
      RETURNING ${COLUMNS}`,
    [keyId, tenantId],
  );
  if (!rows[0]) throw new NotFoundError('API key not found');
  return rows[0];
}
