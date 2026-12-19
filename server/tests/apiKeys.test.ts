import { describe, expect, it } from 'vitest';
import { api, newTenant } from './helpers';

describe('API keys', () => {
  it('creates, lists (newest first) and revokes keys', async () => {
    const t = await newTenant();
    const created = await api().post('/api/apikeys').set(t.auth).send({ name: 'Production' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: 'Production', active: true });
    expect(created.body.apiKey).toMatch(/^bs_/);
    expect(created.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

    const list = await api().get('/api/apikeys').set(t.auth);
    expect(list.status).toBe(200);
    expect(list.body.map((k: { name: string }) => k.name)).toEqual(['Production', 'Default Key']);

    const revoked = await api().delete(`/api/apikeys/${created.body.id}`).set(t.auth);
    expect(revoked.status).toBe(200);
    expect(revoked.body.active).toBe(false);
  });

  it('validates the key name', async () => {
    const t = await newTenant();
    const res = await api().post('/api/apikeys').set(t.auth).send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.fields.name).toBe('Key name is required');
  });

  it('a revoked key can no longer authenticate', async () => {
    const t = await newTenant();
    const list = await api().get('/api/apikeys').set(t.auth);
    await api().delete(`/api/apikeys/${list.body[0].id}`).set(t.auth).expect(200);
    const res = await api().get('/api/dashboard').set('X-API-KEY', t.apiKey);
    expect(res.status).toBe(401);
  });

  it("tenant isolation: cannot list or revoke another tenant's key", async () => {
    const a = await newTenant('A');
    const b = await newTenant('B');
    const aKeys = await api().get('/api/apikeys').set(a.auth);

    const bList = await api().get('/api/apikeys').set(b.auth);
    expect(bList.body.map((k: { id: number }) => k.id)).not.toContain(aKeys.body[0].id);

    const attack = await api().delete(`/api/apikeys/${aKeys.body[0].id}`).set(b.auth);
    expect(attack.status).toBe(404);
    // A's key still works
    await api().get('/api/dashboard').set('X-API-KEY', a.apiKey).expect(200);
  });

  it('least privilege: an API key cannot manage keys (403)', async () => {
    const t = await newTenant();
    await api().get('/api/apikeys').set('X-API-KEY', t.apiKey).expect(403);
    await api().post('/api/apikeys').set('X-API-KEY', t.apiKey).send({ name: 'x' }).expect(403);
  });

  it('rejects unknown API keys with 401', async () => {
    const res = await api().get('/api/dashboard').set('X-API-KEY', 'bs_doesnotexist');
    expect(res.status).toBe(401);
  });
});
