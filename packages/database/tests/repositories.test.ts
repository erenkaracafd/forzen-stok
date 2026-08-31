import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDatabase, SqliteProductRepository, SqliteSupplierRepository } from '../src/index.js';

const ACCOUNT_A = '00000000-0000-4000-8000-00000000000a';
const ACCOUNT_B = '00000000-0000-4000-8000-00000000000b';
const USER_A = '00000000-0000-4000-8000-00000000001a';
const USER_B = '00000000-0000-4000-8000-00000000001b';

describe('account-scoped repositories', () => {
  let database: AppDatabase;

  beforeEach(() => {
    database = new AppDatabase();
    database.migrate();
    database.ensureAccount(ACCOUNT_A, USER_A, 'Account A');
    database.ensureAccount(ACCOUNT_B, USER_B, 'Account B');
  });

  afterEach(() => database.close());

  it('isolates supplier searches by account', () => {
    const repository = new SqliteSupplierRepository(database);
    repository.create(ACCOUNT_A, { name: 'Atlas Parts' });
    repository.create(ACCOUNT_B, { name: 'Other Supplier' });

    expect(repository.search(ACCOUNT_A, '', 30).map((item) => item.name)).toEqual(['Atlas Parts']);
    expect(repository.search(ACCOUNT_B, '', 30).map((item) => item.name)).toEqual(['Other Supplier']);
  });

  it('finds products by name, primary code, and alias', () => {
    const repository = new SqliteProductRepository(database);
    repository.create(ACCOUNT_A, { name: 'Brake Pad', primaryCode: 'BP-10', aliases: ['Front pad'] });

    expect(repository.search(ACCOUNT_A, 'Brake', 30)).toHaveLength(1);
    expect(repository.search(ACCOUNT_A, 'BP-10', 30)).toHaveLength(1);
    expect(repository.search(ACCOUNT_A, 'Front pad', 30)).toHaveLength(1);
    expect(repository.search(ACCOUNT_B, 'Brake', 30)).toHaveLength(0);
  });

  it('applies migrations idempotently', () => {
    expect(database.migrate()).toEqual([]);
  });

  it('rejects cross-account relationships at the database boundary', () => {
    const suppliers = new SqliteSupplierRepository(database);
    const products = new SqliteProductRepository(database);
    const supplier = suppliers.create(ACCOUNT_A, { name: 'Account A Supplier' });
    const foreignProduct = products.create(ACCOUNT_B, { name: 'Account B Product' });

    expect(() => database.connection.prepare(`
      INSERT INTO supplier_products(
        id, account_id, supplier_id, canonical_product_id,
        supplier_product_code, supplier_product_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      '20000000-0000-4000-8000-000000000001', ACCOUNT_A, supplier.id, foreignProduct.id,
      'CROSS-1', 'Invalid mapping', new Date().toISOString(), new Date().toISOString()
    )).toThrow();
  });
});
