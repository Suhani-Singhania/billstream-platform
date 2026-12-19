import type { NextFunction, Request, Response } from 'express';
import { verifyToken } from '../lib/jwt';
import { findActiveKey } from '../services/apiKeyService';
import { isGatewayRequestAllowed } from '../services/rateLimiter';
import { recordUsage } from '../services/usageService';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';

// Who is calling. Humans log in with a JWT (ROLE_USER, full access); machines send an X-API-KEY
// (ROLE_API_CLIENT, read-only). Both resolve to the same shape, and every query is scoped by the
// tenantId stored HERE - never by a tenant id the client sends.
export type Role = 'ROLE_USER' | 'ROLE_API_CLIENT';
export interface Principal {
  username: string;
  tenantId: number;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      principal?: Principal;
    }
  }
}

/**
 * Runs on every request (like Spring's ApiKeyFilter). If an X-API-KEY header is present:
 *  - unknown/revoked key  -> 401
 *  - over 100 req/min     -> 429 (and the 429 is still recorded as usage)
 *  - valid                -> sets req.principal, and records usage AFTER the response is sent,
 *                            using the real final status code.
 */
export async function apiKeyAuth(req: Request, res: Response, next: NextFunction) {
  const rawKey = req.header('X-API-KEY');
  if (!rawKey) return next();

  const key = await findActiveKey(rawKey);
  if (!key) {
    console.warn(`Rejected request with invalid/unknown API key from ${req.ip}`);
    return res.status(401).json({ error: 'Invalid or Deactivated API Key.' });
  }

  const log = (status: number) =>
    recordUsage(key.tenantId, key.id, req.originalUrl.split('?')[0], req.method, status).catch((err) =>
      console.error('Failed to record usage', err),
    );

  if (!(await isGatewayRequestAllowed(rawKey))) {
    console.warn(`Rate limit exceeded for API key id ${key.id} (tenant ${key.tenantId})`);
    await log(429);
    return res.status(429).json({ error: 'Rate Limit Exceeded. Upgrade your plan.' });
  }

  req.principal = { username: key.companyName, tenantId: key.tenantId, role: 'ROLE_API_CLIENT' };
  res.on('finish', () => void log(res.statusCode));
  next();
}

/** Like Spring's JwtAuthenticationFilter: only used if an API key hasn't already authenticated. */
export function jwtAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header('Authorization');
  if (!req.principal && header?.startsWith('Bearer ')) {
    const claims = verifyToken(header.slice(7));
    if (claims) req.principal = { ...claims, role: 'ROLE_USER' };
  }
  next();
}

/** Any authenticated caller (JWT or API key). */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.principal) return next(new UnauthorizedError());
  next();
}

/** JWT users only: API keys are read-only and get 403 on key management and billing triggers. */
export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.principal) return next(new UnauthorizedError());
  if (req.principal.role !== 'ROLE_USER') return next(new ForbiddenError());
  next();
}

/** Safe accessor for route handlers that run after requireAuth/requireUser. */
export function principalOf(req: Request): Principal {
  if (!req.principal) throw new UnauthorizedError();
  return req.principal;
}
