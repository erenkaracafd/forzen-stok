import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { AppDatabase } from '@peder/database';
import { DEV_ACCOUNT_ID, DEV_USER_ID } from '@peder/domain';
import { createApp } from '../src/app.js';

const headers = { 'x-account-id': DEV_ACCOUNT_ID, 'x-user-id': DEV_USER_ID };

describe('supplier and product API', () => {
  let database: AppDatabase;
  let app: FastifyInstance;

  beforeEach(async () => {
    database = new AppDatabase();
    database.migrate();
    database.ensureAccount(DEV_ACCOUNT_ID, DEV_USER_ID);
    app = await createApp(database);
  });

  afterEach(async () => {
    await app.close();
    database.close();
  });

  it('creates and searches a supplier', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/suppliers', headers, payload: { name: 'Marmara Parca' } });
    expect(created.statusCode).toBe(201);

    const result = await app.inject({ method: 'GET', url: '/v1/suppliers?q=Marmara', headers });
    expect(result.statusCode).toBe(200);
    expect(result.json().data).toHaveLength(1);
  });

  it('accepts client-generated product UUIDs for idempotent offline creation', async () => {
    const id = '10000000-0000-4000-8000-000000000001';
    const response = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers,
      payload: { id, name: 'Fren Balatasi', primaryCode: 'FB-1' }
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data.id).toBe(id);
  });

  it('rejects an unknown account/user identity', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/products',
      headers: { ...headers, 'x-user-id': '99999999-9999-4999-8999-999999999999' }
    });
    expect(response.statusCode).toBe(401);
  });
});
