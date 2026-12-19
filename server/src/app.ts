import express from 'express';
import cors from 'cors';
import { config } from './config';
import { pool } from './db/pool';
import { redis } from './lib/redis';
import { apiKeyAuth, jwtAuth, requireAuth } from './middleware/auth';
import { errorHandler, notFound, requestLogger } from './middleware/errorHandler';
import { authRouter } from './routes/auth';
import { apiKeysRouter } from './routes/apiKeys';
import { analyticsRouter, billingRouter, dashboardRouter, usageRouter } from './routes/usage';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render sits behind a proxy; needed for the real client IP

  app.use(requestLogger);
  app.use(cors({
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-API-KEY', 'Idempotency-Key'],
    exposedHeaders: ['Authorization'],
    credentials: true,
  }));
  app.use(express.json({ limit: '100kb' }));

  // Health check for Render/Docker (same URL as Spring Actuator). Checks DB and Redis.
  app.get('/actuator/health', async (_req, res) => {
    try {
      await Promise.all([pool.query('SELECT 1'), redis.ping()]);
      res.json({ status: 'UP' });
    } catch {
      res.status(503).json({ status: 'DOWN' });
    }
  });

  // Order matters: API key first, then JWT (JWT is only used if no API key authenticated).
  app.use(apiKeyAuth);
  app.use(jwtAuth);

  app.use('/api/auth', authRouter);
  app.use('/api/apikeys', apiKeysRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/billing', billingRouter);
  app.use('/api/usage', usageRouter);

  // Unknown routes: unauthenticated callers get 401 (don't reveal which routes exist), others 404.
  app.use(requireAuth, notFound);
  app.use(errorHandler);
  return app;
}
