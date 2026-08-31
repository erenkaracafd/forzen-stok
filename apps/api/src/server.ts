import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppDatabase } from '@peder/database';
import { DEV_ACCOUNT_ID, DEV_USER_ID } from '@peder/domain';
import { createApp } from './app.js';

const defaultDatabasePath = fileURLToPath(new URL('../../../data/peder-stok.db', import.meta.url));
const databasePath = process.env.DATABASE_PATH ? resolve(process.env.DATABASE_PATH) : defaultDatabasePath;
const database = new AppDatabase(databasePath);
database.migrate();

// Authentication is deliberately a boundary in Phase 1. This local identity is
// seeded only to make a fresh checkout runnable; production will use verified claims.
database.ensureAccount(DEV_ACCOUNT_ID, DEV_USER_ID);

const app = await createApp(database, true);
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

const shutdown = async (): Promise<void> => {
  await app.close();
  database.close();
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port, host });
