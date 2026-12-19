import crypto from 'node:crypto';

// All configuration comes from environment variables (12-factor style), read once at startup.
function list(value: string | undefined, fallback: string): string[] {
  return (value ?? fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function jwtKey(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.trim()) {
    // Same format as the Spring backend (base64-decoded HMAC key), so tokens stay compatible.
    return Buffer.from(secret, 'base64');
  }
  console.warn(
    'JWT_SECRET is not set - generating an ephemeral signing key for this run only. ' +
      'All sessions will be invalidated on restart. Set JWT_SECRET (openssl rand -base64 32).',
  );
  return crypto.randomBytes(32);
}

// Accepts DATABASE_URL, or the Spring-era variables (DB_URL=jdbc:postgresql://..., DB_USERNAME,
// DB_PASSWORD) so the existing Render environment works without changes.
function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.DB_URL) {
    const url = new URL(process.env.DB_URL.replace(/^jdbc:/, ''));
    if (process.env.DB_USERNAME) url.username = encodeURIComponent(process.env.DB_USERNAME);
    if (process.env.DB_PASSWORD) url.password = encodeURIComponent(process.env.DB_PASSWORD);
    url.searchParams.delete('sslmode'); // SSL is controlled by DB_SSL below
    return url.toString();
  }
  return 'postgres://postgres@localhost:5432/billstream';
}

// Accepts REDIS_URL, or the Spring-era REDIS_HOST / REDIS_PORT / REDIS_PASSWORD / REDIS_SSL.
function redisUrl(): string {
  if (process.env.REDIS_URL) return process.env.REDIS_URL;
  const scheme = process.env.REDIS_SSL === 'true' ? 'rediss' : 'redis';
  const auth = process.env.REDIS_PASSWORD ? `default:${encodeURIComponent(process.env.REDIS_PASSWORD)}@` : '';
  return `${scheme}://${auth}${process.env.REDIS_HOST ?? 'localhost'}:${process.env.REDIS_PORT ?? 6379}`;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  databaseUrl: databaseUrl(),
  // Supabase requires SSL. On by default when using the Spring-era DB_URL, or set DB_SSL=true.
  dbSsl: process.env.DB_SSL ? process.env.DB_SSL === 'true' : Boolean(process.env.DB_URL?.includes('supabase')),
  redisUrl: redisUrl(),
  jwtKey: jwtKey(),
  jwtValidityHours: 10,
  enableJobs: process.env.ENABLE_JOBS === 'true',
  corsOrigins: list(process.env.CORS_ALLOWED_ORIGINS, 'http://localhost:3000,http://localhost:5173'),

  // Pricing: first 1000 requests per cycle are free, then 0.001 per request.
  freeRequestAllowance: 1000,
  pricePerRequest: 0.001,
  quotaLimit: 10_000,

  // Token-bucket limits (requests per minute)
  gatewayLimitPerMin: 100,
  loginLimitPerMin: 10,
};
