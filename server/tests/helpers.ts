import request from 'supertest';
import { createApp } from '../src/app';

export const app = createApp();
export const api = () => request(app);

let counter = 0;

/** Registers a fresh tenant and logs in. Returns its JWT and the default API key. */
export async function newTenant(company = 'Acme') {
  counter += 1;
  const username = `user${counter}${Date.now() % 10000}`;
  const password = 'secret123';
  const reg = await api().post('/api/auth/register').send({
    companyName: company, username, password, email: `${username}@example.com`,
  });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.body)}`);
  const login = await api().post('/api/auth/login').send({ username, password });
  return {
    username,
    password,
    token: login.body.token as string,
    apiKey: reg.body.apiKey as string,
    auth: { Authorization: `Bearer ${login.body.token}` },
  };
}
