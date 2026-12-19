import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { api, newTenant } from './helpers';

describe('auth', () => {
  it('registers a tenant and returns a working default API key', async () => {
    const res = await api().post('/api/auth/register').send({
      companyName: 'Acme', username: 'alice', password: 'secret123', email: 'alice@example.com',
    });
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Tenant and Admin User registered successfully');
    expect(res.body.apiKey).toMatch(/^bs_[A-Za-z0-9_-]{32}$/);

    const viaKey = await api().get('/api/dashboard').set('X-API-KEY', res.body.apiKey);
    expect(viaKey.status).toBe(200);
  });

  it('rejects invalid registration with field-level errors', async () => {
    const res = await api().post('/api/auth/register').send({
      companyName: '', username: 'ab', password: '123', email: 'not-an-email',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    expect(Object.keys(res.body.fields).sort()).toEqual(['companyName', 'email', 'password', 'username']);
  });

  it('rejects duplicate username and duplicate email', async () => {
    const body = { companyName: 'A', username: 'alice', password: 'secret123', email: 'a@example.com' };
    await api().post('/api/auth/register').send(body).expect(201);

    const dupUser = await api().post('/api/auth/register').send({ ...body, email: 'b@example.com' });
    expect(dupUser.status).toBe(400);
    expect(dupUser.body.error).toBe('Username is already taken');

    const dupEmail = await api().post('/api/auth/register').send({ ...body, username: 'bobby' });
    expect(dupEmail.status).toBe(400);
    expect(dupEmail.body.error).toBe('Email is already registered');
  });

  it('logs in with correct credentials and returns a token', async () => {
    const t = await newTenant('Acme');
    const res = await api().post('/api/auth/login').send({ username: t.username, password: t.password });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ expiresInHours: 10, companyName: 'Acme' });
    const claims = jwt.decode(res.body.token) as jwt.JwtPayload;
    expect(claims.sub).toBe(t.username);
    expect(typeof claims.tenantId).toBe('number');
  });

  it('gives the same 401 for a wrong password and an unknown user', async () => {
    const t = await newTenant();
    const wrongPw = await api().post('/api/auth/login').send({ username: t.username, password: 'nope123' });
    const noUser = await api().post('/api/auth/login').send({ username: 'ghost', password: 'nope123' });
    expect(wrongPw.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPw.body).toEqual(noUser.body);
  });

  it('throttles login attempts per username after 10 per minute', async () => {
    const t = await newTenant();
    for (let i = 0; i < 8; i++) {
      await api().post('/api/auth/login').send({ username: t.username, password: 'wrong' }).expect(401);
    }
    // newTenant() already used 1 attempt, so attempts 10 succeeds and 11 is blocked
    await api().post('/api/auth/login').send({ username: t.username, password: t.password }).expect(200);
    const blocked = await api().post('/api/auth/login').send({ username: t.username, password: t.password });
    expect(blocked.status).toBe(429);
  });

  it('returns the profile for a logged-in user', async () => {
    const t = await newTenant('Acme');
    const res = await api().get('/api/auth/profile').set(t.auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      username: t.username, email: `${t.username}@example.com`, companyName: 'Acme', roles: ['ROLE_USER'],
    });
    expect(typeof res.body.tenantId).toBe('number');
  });

  it('rejects missing, malformed and forged tokens with 401', async () => {
    await api().get('/api/auth/profile').expect(401);
    await api().get('/api/auth/profile').set('Authorization', 'Bearer not.a.jwt').expect(401);
    const forged = jwt.sign({ tenantId: 1 }, 'some-other-secret', { subject: 'alice' });
    const res = await api().get('/api/auth/profile').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Authentication required' });
  });

  it('rejects an expired token', async () => {
    const key = Buffer.from(process.env.JWT_SECRET!, 'base64');
    const expired = jwt.sign({ tenantId: 1, exp: Math.floor(Date.now() / 1000) - 60 }, key, { subject: 'x' });
    await api().get('/api/dashboard').set('Authorization', `Bearer ${expired}`).expect(401);
  });

  it('logs out', async () => {
    const t = await newTenant();
    const res = await api().post('/api/auth/logout').set(t.auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Logged out successfully' });
  });

  it('returns 400 for a malformed JSON body', async () => {
    const res = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
  });
});
