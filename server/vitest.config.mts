import { defineConfig } from 'vitest/config';

// Tests run against REAL Postgres + Redis (no mocks), one file at a time because they share a DB.
export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    setupFiles: ['./tests/setup.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/billstream_test',
      REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
      JWT_SECRET: 'dGVzdC1zZWNyZXQta2V5LWZvci1iaWxsc3RyZWFtLXRlc3RzLTMyYg==',
      CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
    },
  },
});
