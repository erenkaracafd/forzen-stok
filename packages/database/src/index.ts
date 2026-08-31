import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  productSchema,
  supplierSchema,
  type CreateProduct,
  type CreateSupplier,
  type Product,
  type Supplier
} from '@peder/contracts';
import type { ProductRepository, SupplierRepository } from '@peder/domain';

type SqlValue = null | number | string | bigint | Uint8Array;
type Row = Record<string, SqlValue>;

const migrationsDirectory = fileURLToPath(new URL('../migrations', import.meta.url));

export class AppDatabase {
  readonly connection: DatabaseSync;

  constructor(path = ':memory:') {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.connection = new DatabaseSync(path);
    this.connection.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  }

  migrate(): string[] {
    this.connection.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    const applied = new Set(
      (this.connection.prepare('SELECT name FROM schema_migrations').all() as Row[]).map((row) => String(row.name))
    );
    const completed: string[] = [];
    for (const name of readdirSync(migrationsDirectory).filter((file) => file.endsWith('.sql')).sort()) {
      if (applied.has(name)) continue;
      const sql = readFileSync(resolve(migrationsDirectory, name), 'utf8');
      this.connection.exec('BEGIN IMMEDIATE');
      try {
        this.connection.exec(sql);
        this.connection.prepare('INSERT INTO schema_migrations(name, applied_at) VALUES (?, ?)')
          .run(name, new Date().toISOString());
        this.connection.exec('COMMIT');
        completed.push(name);
      } catch (error) {
        this.connection.exec('ROLLBACK');
        throw error;
      }
    }
    return completed;
  }

  ensureAccount(accountId: string, userId: string, accountName = 'Development Account'): void {
    const now = new Date().toISOString();
    this.connection.prepare('INSERT OR IGNORE INTO accounts(id, name, created_at) VALUES (?, ?, ?)')
      .run(accountId, accountName, now);
    this.connection.prepare('INSERT OR IGNORE INTO users(id, account_id, created_at) VALUES (?, ?, ?)')
      .run(userId, accountId, now);
  }

  hasIdentity(accountId: string, userId: string): boolean {
    return Boolean(this.connection.prepare(
      'SELECT 1 FROM users WHERE account_id = ? AND id = ?'
    ).get(accountId, userId));
  }

  close(): void {
    this.connection.close();
  }
}

function supplierFromRow(row: Row): Supplier {
  return supplierSchema.parse({
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    taxNumber: row.tax_number,
    parserType: row.parser_type,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function productFromRow(row: Row): Product {
  return productSchema.parse({
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    primaryCode: row.primary_code,
    aliases: JSON.parse(String(row.aliases_json)) as unknown,
    archived: Boolean(row.archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

export class SqliteSupplierRepository implements SupplierRepository {
  constructor(private readonly db: AppDatabase) {}

  create(accountId: string, input: CreateSupplier): Supplier {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      INSERT INTO suppliers(id, account_id, name, tax_number, parser_type, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, accountId, input.name.trim(), input.taxNumber ?? null, input.parserType ?? null, input.notes ?? null, now, now);
    return this.getById(accountId, id)!;
  }

  search(accountId: string, query: string, limit: number): Supplier[] {
    const pattern = `%${query.trim()}%`;
    const rows = this.db.connection.prepare(`
      SELECT * FROM suppliers
      WHERE account_id = ? AND archived = 0 AND (name LIKE ? OR COALESCE(tax_number, '') LIKE ?)
      ORDER BY name COLLATE NOCASE LIMIT ?
    `).all(accountId, pattern, pattern, limit) as Row[];
    return rows.map(supplierFromRow);
  }

  getById(accountId: string, id: string): Supplier | null {
    const row = this.db.connection.prepare(
      'SELECT * FROM suppliers WHERE account_id = ? AND id = ? AND archived = 0'
    ).get(accountId, id) as Row | undefined;
    return row ? supplierFromRow(row) : null;
  }
}

export class SqliteProductRepository implements ProductRepository {
  constructor(private readonly db: AppDatabase) {}

  create(accountId: string, input: CreateProduct): Product {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      INSERT INTO canonical_products(id, account_id, name, primary_code, aliases_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, accountId, input.name.trim(), input.primaryCode ?? null, JSON.stringify(input.aliases ?? []), now, now);
    return this.getById(accountId, id)!;
  }

  search(accountId: string, query: string, limit: number): Product[] {
    const pattern = `%${query.trim()}%`;
    const rows = this.db.connection.prepare(`
      SELECT DISTINCT p.* FROM canonical_products p
      LEFT JOIN supplier_products sp
        ON sp.account_id = p.account_id AND sp.canonical_product_id = p.id
      WHERE p.account_id = ? AND p.archived = 0
        AND (p.name LIKE ? OR COALESCE(p.primary_code, '') LIKE ? OR p.aliases_json LIKE ?
             OR COALESCE(sp.supplier_product_code, '') LIKE ? OR COALESCE(sp.supplier_product_name, '') LIKE ?)
      ORDER BY p.name COLLATE NOCASE LIMIT ?
    `).all(accountId, pattern, pattern, pattern, pattern, pattern, limit) as Row[];
    return rows.map(productFromRow);
  }

  getById(accountId: string, id: string): Product | null {
    const row = this.db.connection.prepare(
      'SELECT * FROM canonical_products WHERE account_id = ? AND id = ? AND archived = 0'
    ).get(accountId, id) as Row | undefined;
    return row ? productFromRow(row) : null;
  }
}
