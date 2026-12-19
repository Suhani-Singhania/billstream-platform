import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool';
import { generateToken } from '../lib/jwt';
import { BadRequestError, RateLimitError, UnauthorizedError } from '../lib/errors';
import { isLoginAttemptAllowed } from '../services/rateLimiter';
import { createKey } from '../services/apiKeyService';
import { principalOf, requireAuth } from '../middleware/auth';
import { config } from '../config';

export const authRouter = Router();

// Request validation (replaces the @NotBlank/@Size/@Email annotations on the Java DTOs)
const registerSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required')
    .max(100, 'Company name must be at most 100 characters'),
  username: z.string().trim().min(4, 'Username must be between 4 and 20 characters')
    .max(20, 'Username must be between 4 and 20 characters'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  email: z.string().trim().email('Invalid email format'),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

/** POST /api/auth/register: creates tenant + admin user + first API key in ONE transaction. */
authRouter.post('/register', async (req, res) => {
  const body = registerSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, 10);

  const apiKey = await withTransaction(async (db) => {
    const { rows: taken } = await db.query<{ username: string; email: string }>(
      'SELECT username, email FROM users WHERE username = $1 OR email = $2',
      [body.username, body.email],
    );
    if (taken.some((u) => u.username === body.username)) throw new BadRequestError('Username is already taken');
    if (taken.length) throw new BadRequestError('Email is already registered');

    const { rows: [tenant] } = await db.query<{ id: number }>(
      `INSERT INTO tenants (company_name, is_active, created_at)
       VALUES ($1, TRUE, LOCALTIMESTAMP) RETURNING id`,
      [body.companyName],
    );
    const { rows: [user] } = await db.query<{ id: number }>(
      `INSERT INTO users (username, password, email, is_active, created_at, tenant_id)
       VALUES ($1, $2, $3, TRUE, LOCALTIMESTAMP, $4) RETURNING id`,
      [body.username, passwordHash, body.email, tenant.id],
    );
    await db.query(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'ROLE_USER'`,
      [user.id],
    );
    const key = await createKey(tenant.id, 'Default Key', db);
    console.info(`Registered tenant '${body.companyName}' (id=${tenant.id}) with admin '${body.username}'`);
    return key.apiKey;
  });

  res.status(201).json({ message: 'Tenant and Admin User registered successfully', apiKey });
});

/** POST /api/auth/login: rate-limited per username, returns a JWT. */
authRouter.post('/login', async (req, res) => {
  const { username, password } = loginSchema.parse(req.body);

  if (!(await isLoginAttemptAllowed(username))) {
    console.warn(`Login rate limit exceeded for '${username}' from ${req.ip}`);
    throw new RateLimitError('Too many login attempts. Please try again in a minute.');
  }

  const { rows: [user] } = await pool.query<{ password: string; tenantId: number; companyName: string }>(
    `SELECT u.password, u.tenant_id AS "tenantId", t.company_name AS "companyName"
       FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE u.username = $1`,
    [username],
  );
  // Same message whether the user exists or not, so attackers can't discover valid usernames.
  if (!user || !(await bcrypt.compare(password, user.password))) {
    console.warn(`Failed login attempt for '${username}' from ${req.ip}`);
    throw new UnauthorizedError('Invalid username or password');
  }

  res.json({
    token: generateToken(username, user.tenantId),
    expiresInHours: config.jwtValidityHours,
    companyName: user.companyName,
  });
});

/** GET /api/auth/profile */
authRouter.get('/profile', requireAuth, async (req, res) => {
  const principal = principalOf(req);
  const { rows: [user] } = await pool.query<{
    username: string; email: string; companyName: string; tenantId: number; roles: string[];
  }>(
    `SELECT u.username, u.email, t.company_name AS "companyName", t.id AS "tenantId",
            COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.username = $1
      GROUP BY u.id, t.id`,
    [principal.username],
  );
  if (!user) throw new UnauthorizedError("This session's user account no longer exists");
  res.json(user);
});

/** POST /api/auth/logout: JWTs are stateless, so the client discards the token. */
authRouter.post('/logout', requireAuth, (req, res) => {
  console.info(`User '${principalOf(req).username}' logged out`);
  res.json({ message: 'Logged out successfully' });
});
