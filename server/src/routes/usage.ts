import { Router } from 'express';
import { z } from 'zod';
import { principalOf, requireAuth, requireUser } from '../middleware/auth';
import {
  generateInvoice, getBillingHistory, getDashboardMetrics, getTenantAnalytics, listUsage,
} from '../services/usageService';

// Read endpoints: any authenticated caller (JWT user OR API key, which is read-only).
export const dashboardRouter = Router();
dashboardRouter.get('/', requireAuth, async (req, res) => {
  res.json(await getDashboardMetrics(principalOf(req).tenantId));
});

export const analyticsRouter = Router();
analyticsRouter.get('/', requireAuth, async (req, res) => {
  res.json(await getTenantAnalytics(principalOf(req).tenantId));
});

// GET /api/usage?limit=20&cursor=123 -> { items, nextCursor }   (newest first)
const usageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.coerce.number().int().positive().optional(),
});
export const usageRouter = Router();
usageRouter.get('/', requireAuth, async (req, res) => {
  const { limit, cursor } = usageQuery.parse(req.query);
  res.json(await listUsage(principalOf(req).tenantId, limit, cursor));
});

export const billingRouter = Router();
billingRouter.get('/invoices', requireAuth, async (req, res) => {
  res.json(await getBillingHistory(principalOf(req).tenantId));
});

// Generating an invoice changes data, so only JWT users may do it. Optional Idempotency-Key header:
// retries with the same key return the original invoice (200) instead of creating a new one (201).
billingRouter.post('/invoices/generate', requireUser, async (req, res) => {
  const key = req.header('Idempotency-Key')?.trim() || undefined;
  const { invoice, replayed } = await generateInvoice(principalOf(req).tenantId, key);
  res.status(replayed ? 200 : 201).json(invoice);
});
