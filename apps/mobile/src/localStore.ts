import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import {
  productSchema,
  purchaseRecordSchema,
  supplierSchema,
  type Product,
  type PurchaseRecord,
  type Supplier
} from '@peder/contracts';
import { DEV_ACCOUNT_ID } from './config';
import { USER_LOCALE } from './i18n';
import { createInitializationGate } from './initializationGate';

// In-memory fallback for web and environments where SQLite is unsupported or hanging
const memoryEntities = new Map<string, { searchText: string; payloadJson: string }>();
const memoryPurchases = new Map<string, { productId: string; supplierId: string; payloadJson: string; purchaseDate: string }>();

function isWeb(): boolean {
  return Platform.OS === 'web';
}

const databaseGate = createInitializationGate(async () => {
  if (isWeb()) {
    return null;
  }

  // Use a 3-second timeout for SQLite database opening to prevent hanging on devices/simulators
  const openPromise = (async () => {
    const db = await SQLite.openDatabaseAsync('peder-stok-local.db');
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
      CREATE TABLE IF NOT EXISTS local_purchases (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        supplier_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        purchase_date TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS local_purchases_product_idx
        ON local_purchases(account_id, product_id, purchase_date DESC);
      CREATE INDEX IF NOT EXISTS local_purchases_supplier_idx
        ON local_purchases(account_id, supplier_id, purchase_date DESC);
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
  })();

  const timeoutPromise = new Promise<null>((resolve) => {
    setTimeout(() => {
      console.warn('SQLite initialization timed out; using in-memory store.');
      resolve(null);
    }, 3000);
  });

  return Promise.race([openPromise, timeoutPromise]);
});

async function database(): Promise<SQLite.SQLiteDatabase | null> {
  return databaseGate.ready();
}

export async function initializeLocalDatabase(): Promise<void> {
  await databaseGate.ready();
}

async function cache(entityType: 'product' | 'supplier', entities: Array<Product | Supplier>): Promise<void> {
  const db = await database();
  if (!db) {
    for (const entity of entities) {
      const searchText = entityType === 'product'
        ? `${entity.name} ${(entity as Product).primaryCode ?? ''} ${(entity as Product).aliases.join(' ')}`
        : `${entity.name} ${(entity as Supplier).taxNumber ?? ''}`;
      const key = `${DEV_ACCOUNT_ID}:${entityType}:${entity.id}`;
      memoryEntities.set(key, {
        searchText: searchText.toLocaleLowerCase(USER_LOCALE),
        payloadJson: JSON.stringify(entity)
      });
    }
    return;
  }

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
  const q = query.toLocaleLowerCase(USER_LOCALE);
  if (!db) {
    const results: Product[] = [];
    for (const [key, item] of memoryEntities.entries()) {
      if (key.startsWith(`${DEV_ACCOUNT_ID}:product:`) && item.searchText.includes(q)) {
        results.push(productSchema.parse(JSON.parse(item.payloadJson)));
        if (results.length >= 30) break;
      }
    }
    return results;
  }

  const rows = await db.getAllAsync<{ payload_json: string }>(`
    SELECT payload_json FROM local_entities
    WHERE account_id = ? AND entity_type = 'product' AND search_text LIKE ?
    ORDER BY search_text LIMIT 30
  `, DEV_ACCOUNT_ID, `%${q}%`);
  return rows.map((row) => productSchema.parse(JSON.parse(row.payload_json)));
}

export async function searchCachedSuppliers(query: string): Promise<Supplier[]> {
  const db = await database();
  const q = query.toLocaleLowerCase(USER_LOCALE);
  if (!db) {
    const results: Supplier[] = [];
    for (const [key, item] of memoryEntities.entries()) {
      if (key.startsWith(`${DEV_ACCOUNT_ID}:supplier:`) && item.searchText.includes(q)) {
        results.push(supplierSchema.parse(JSON.parse(item.payloadJson)));
        if (results.length >= 30) break;
      }
    }
    return results;
  }

  const rows = await db.getAllAsync<{ payload_json: string }>(`
    SELECT payload_json FROM local_entities
    WHERE account_id = ? AND entity_type = 'supplier' AND search_text LIKE ?
    ORDER BY search_text LIMIT 30
  `, DEV_ACCOUNT_ID, `%${q}%`);
  return rows.map((row) => supplierSchema.parse(JSON.parse(row.payload_json)));
}

export async function cachePurchases(purchases: PurchaseRecord[]): Promise<void> {
  const db = await database();
  if (!db) {
    for (const p of purchases) {
      memoryPurchases.set(p.id, {
        productId: p.productId,
        supplierId: p.supplierId,
        payloadJson: JSON.stringify(p),
        purchaseDate: p.purchaseDate
      });
    }
    return;
  }

  await db.withTransactionAsync(async () => {
    for (const p of purchases) {
      await db.runAsync(`
        INSERT INTO local_purchases(id, account_id, product_id, supplier_id, payload_json, purchase_date, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `, p.id, DEV_ACCOUNT_ID, p.productId, p.supplierId, JSON.stringify(p), p.purchaseDate, new Date().toISOString());
    }
  });
}

export async function getCachedPurchasesForProduct(productId: string): Promise<PurchaseRecord[]> {
  const db = await database();
  if (!db) {
    const list: PurchaseRecord[] = [];
    for (const item of memoryPurchases.values()) {
      if (item.productId === productId) {
        list.push(purchaseRecordSchema.parse(JSON.parse(item.payloadJson)));
      }
    }
    return list.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
  }

  const rows = await db.getAllAsync<{ payload_json: string }>(`
    SELECT payload_json FROM local_purchases
    WHERE account_id = ? AND product_id = ?
    ORDER BY purchase_date DESC
  `, DEV_ACCOUNT_ID, productId);
  return rows.map((row) => purchaseRecordSchema.parse(JSON.parse(row.payload_json)));
}

export async function getCachedPurchasesForSupplier(supplierId: string): Promise<PurchaseRecord[]> {
  const db = await database();
  if (!db) {
    const list: PurchaseRecord[] = [];
    for (const item of memoryPurchases.values()) {
      if (item.supplierId === supplierId) {
        list.push(purchaseRecordSchema.parse(JSON.parse(item.payloadJson)));
      }
    }
    return list.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
  }

  const rows = await db.getAllAsync<{ payload_json: string }>(`
    SELECT payload_json FROM local_purchases
    WHERE account_id = ? AND supplier_id = ?
    ORDER BY purchase_date DESC
  `, DEV_ACCOUNT_ID, supplierId);
  return rows.map((row) => purchaseRecordSchema.parse(JSON.parse(row.payload_json)));
}
