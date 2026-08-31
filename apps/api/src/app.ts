import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  createProductSchema,
  createSupplierSchema,
  searchQuerySchema,
  uuidSchema
} from '@peder/contracts';
import {
  SqliteProductRepository,
  SqliteSupplierRepository
} from '@peder/database';
import type { AppDatabase } from '@peder/database';
import type { RequestIdentity } from '@peder/domain';

const identityHeadersSchema = z.object({
  'x-account-id': uuidSchema,
  'x-user-id': uuidSchema
});

function readIdentity(request: FastifyRequest, database: AppDatabase): RequestIdentity {
  const headers = identityHeadersSchema.parse(request.headers);
  const identity = { accountId: headers['x-account-id'], userId: headers['x-user-id'] };
  if (!database.hasIdentity(identity.accountId, identity.userId)) {
    const error = new Error('The supplied user does not belong to the account.');
    Object.assign(error, { statusCode: 401, code: 'INVALID_IDENTITY' });
    throw error;
  }
  return identity;
}

export async function createApp(database: AppDatabase, logging = false): Promise<FastifyInstance> {
  const app = Fastify({ logger: logging });
  const suppliers = new SqliteSupplierRepository(database);
  const products = new SqliteProductRepository(database);

  await app.register(cors, { origin: true });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Request validation failed.', details: error.issues });
    }
    const coded = error as Error & { code?: string; statusCode?: number };
    if (coded.code?.startsWith('SQLITE_CONSTRAINT')) {
      return reply.status(409).send({ error: 'CONFLICT', message: 'A record with the same unique value already exists.' });
    }
    return reply.status(coded.statusCode ?? 500).send({
      error: coded.code ?? 'INTERNAL_ERROR',
      message: coded.statusCode ? coded.message : 'An unexpected error occurred.'
    });
  });

  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/v1/suppliers', async (request) => {
    const identity = readIdentity(request, database);
    const query = searchQuerySchema.parse(request.query);
    return { data: suppliers.search(identity.accountId, query.q, query.limit) };
  });

  app.post('/v1/suppliers', async (request, reply) => {
    const identity = readIdentity(request, database);
    const input = createSupplierSchema.parse(request.body);
    const supplier = suppliers.create(identity.accountId, input);
    return reply.status(201).send({ data: supplier });
  });

  app.get('/v1/products', async (request) => {
    const identity = readIdentity(request, database);
    const query = searchQuerySchema.parse(request.query);
    return { data: products.search(identity.accountId, query.q, query.limit) };
  });

  app.post('/v1/products', async (request, reply) => {
    const identity = readIdentity(request, database);
    const input = createProductSchema.parse(request.body);
    const product = products.create(identity.accountId, input);
    return reply.status(201).send({ data: product });
  });

  return app;
}
