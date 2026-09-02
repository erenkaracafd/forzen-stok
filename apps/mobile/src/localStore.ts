import * as SQLite from 'expo-sqlite';
import {
  productSchema,
  supplierSchema,
  type Product,
  type Supplier
} from '@peder/contracts';
import { DEV_ACCOUNT_ID } from './config';
import { USER_LOCALE } from './i18n';
import { createInitializationGate } from './initializationGate';

const databaseGate = createInitializationGate(async () => {
  const db = await SQLite.openDatabaseAsync('peder-stok-local.db');
  try {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS local_entities (
        account_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        search_text TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        server_version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (account_id, entity_type, entity_id)
      );
      CREATE INDEX IF NOT EXISTS local_entities_search_idx
        ON local_entities(account_id, entity_type, search_text);
      CREATE TABLE IF NOT EXISTS sync_outbox (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        operation_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'pending',
        attempt_count INTEGER NOT NULL DEFAULT 0,
        next_attempt_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (account_id, client_id, idempotency_key)
      );
      CREATE TABLE IF NOT EXISTS sync_metadata (
        account_id TEXT PRIMARY KEY,
        pull_cursor TEXT,
        last_synced_at TEXT
      );
    `);
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
});

async function database(): Promise<SQLite.SQLiteDatabase> {
  return databaseGate.ready();
}

export async function initializeLocalDatabase(): Promise<void> {
  await databaseGate.ready();
}

async function cache(entityType: 'product' | 'supplier', entities: Array<Product | Supplier>): Promise<void> {
  const db = await database();
  await db.withTransactionAsync(async () => {
    for (const entity of entities) {
      const searchText = entityType === 'product'
        ? `${entity.name} ${(entity as Product).primaryCode ?? ''} ${(entity as Product).aliases.join(' ')}`
        : `${entity.name} ${(entity as Supplier).taxNumber ?? ''}`;
      await db.runAsync(`
        INSERT INTO local_entities(account_id, entity_type, entity_id, search_text, payload_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id, entity_type, entity_id) DO UPDATE SET
          search_text = excluded.search_text,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `, DEV_ACCOUNT_ID, entityType, entity.id, searchText.toLocaleLowerCase(USER_LOCALE), JSON.stringify(entity), new Date().toISOString());
    }
  });
}

export const cacheProducts = (products: Product[]): Promise<void> => cache('product', products);
export const cacheSuppliers = (suppliers: Supplier[]): Promise<void> => cache('supplier', suppliers);

export async function searchCachedProducts(query: string): Promise<Product[]> {
  const db = await database();
  const rows = await db.getAllAsync<{ payload_json: string }>(`
    SELECT payload_json FROM local_entities
    WHERE account_id = ? AND entity_type = 'product' AND search_text LIKE ?
    ORDER BY search_text LIMIT 30
  `, DEV_ACCOUNT_ID, `%${query.toLocaleLowerCase(USER_LOCALE)}%`);
  return rows.map((row) => productSchema.parse(JSON.parse(row.payload_json)));
}

export async function searchCachedSuppliers(query: string): Promise<Supplier[]> {
  const db = await database();
  const rows = await db.getAllAsync<{ payload_json: string }>(`
    SELECT payload_json FROM local_entities
    WHERE account_id = ? AND entity_type = 'supplier' AND search_text LIKE ?
    ORDER BY search_text LIMIT 30
  `, DEV_ACCOUNT_ID, `%${query.toLocaleLowerCase(USER_LOCALE)}%`);
  return rows.map((row) => supplierSchema.parse(JSON.parse(row.payload_json)));
}
