import { Router } from 'express';
import { z } from 'zod';
import { principalOf, requireUser } from '../middleware/auth';
import { createKey, listForTenant, revoke } from '../services/apiKeyService';
import { NotFoundError } from '../lib/errors';

// Key management is for logged-in humans only (requireUser): an API key cannot create or revoke keys.
export const apiKeysRouter = Router();
apiKeysRouter.use(requireUser);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Key name is required').max(100, 'Key name must be at most 100 characters'),
});

apiKeysRouter.get('/', async (req, res) => {
  res.json(await listForTenant(principalOf(req).tenantId));
});

apiKeysRouter.post('/', async (req, res) => {
  const { name } = createSchema.parse(req.body);
  res.status(201).json(await createKey(principalOf(req).tenantId, name));
});

apiKeysRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new NotFoundError('API key not found');
  res.json(await revoke(principalOf(req).tenantId, id));
});
