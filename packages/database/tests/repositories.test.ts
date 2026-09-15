import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AppDatabase,
  SqliteCurrencyRateRepository,
  SqliteInvoiceRepository,
  SqliteProductRepository,
  SqlitePurchaseRepository,
  SqliteSupplierProductRepository,
  SqliteSupplierRepository
} from '../src/index.js';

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

  it('updates and archives suppliers', () => {
    const repository = new SqliteSupplierRepository(database);
    const supplier = repository.create(ACCOUNT_A, { name: 'Old Name', taxNumber: '111' });

    const updated = repository.update(ACCOUNT_A, supplier.id, { name: 'New Name', notes: 'Trusted' });
    expect(updated.name).toBe('New Name');
    expect(updated.notes).toBe('Trusted');
    expect(updated.taxNumber).toBe('111');

    repository.archive(ACCOUNT_A, supplier.id);
    expect(repository.getById(ACCOUNT_A, supplier.id)).toBeNull();
    expect(repository.getById(ACCOUNT_A, supplier.id, true)?.archived).toBe(true);
    expect(repository.search(ACCOUNT_A, 'New Name', 10)).toHaveLength(0);
  });

  it('updates and archives products', () => {
    const repository = new SqliteProductRepository(database);
    const product = repository.create(ACCOUNT_A, { name: 'Oil Filter', primaryCode: 'OF-1', aliases: ['Filter'] });

    const updated = repository.update(ACCOUNT_A, product.id, { name: 'Heavy Oil Filter', aliases: ['Filter', 'Diesel'] });
    expect(updated.name).toBe('Heavy Oil Filter');
    expect(updated.aliases).toEqual(['Filter', 'Diesel']);

    repository.archive(ACCOUNT_A, product.id);
    expect(repository.getById(ACCOUNT_A, product.id)).toBeNull();
    expect(repository.getById(ACCOUNT_A, product.id, true)?.archived).toBe(true);
    expect(repository.search(ACCOUNT_A, 'Heavy Oil', 10)).toHaveLength(0);
  });

  it('maps and manages supplier products', () => {
    const suppliers = new SqliteSupplierRepository(database);
    const products = new SqliteProductRepository(database);
    const mappings = new SqliteSupplierProductRepository(database);

    const supplier = suppliers.create(ACCOUNT_A, { name: 'Bosch Distributor' });
    const product = products.create(ACCOUNT_A, { name: 'Spark Plug', primaryCode: 'SP-100' });

    const mapping = mappings.create(ACCOUNT_A, {
      supplierId: supplier.id,
      canonicalProductId: product.id,
      supplierProductCode: 'B-SPARK-1',
      supplierProductName: 'Bosch Super 4 Spark Plug'
    });

    expect(mapping.supplierProductCode).toBe('B-SPARK-1');

    const bySupplier = mappings.findBySupplier(ACCOUNT_A, supplier.id);
    expect(bySupplier).toHaveLength(1);
    expect(bySupplier[0]?.supplierProductName).toBe('Bosch Super 4 Spark Plug');

    const byProduct = mappings.findByProduct(ACCOUNT_A, product.id);
    expect(byProduct).toHaveLength(1);

    mappings.delete(ACCOUNT_A, mapping.id);
    expect(mappings.findBySupplier(ACCOUNT_A, supplier.id)).toHaveLength(0);
  });

  it('manages currency rates and manual overrides', () => {
    const rateRepo = new SqliteCurrencyRateRepository(database);

    expect(rateRepo.getRate(ACCOUNT_A, 'TRY', 'TRY', '2026-09-14')?.rate).toBe('1.0000');

    rateRepo.saveRate(ACCOUNT_A, {
      rateDate: '2026-09-14',
      baseCurrency: 'EUR',
      quoteCurrency: 'TRY',
      rate: '42.5000',
      source: 'manual'
    });

    const saved = rateRepo.getRate(ACCOUNT_A, 'EUR', 'TRY', '2026-09-14');
    expect(saved).not.toBeNull();
    expect(saved?.rate).toBe('42.5000');
    expect(saved?.source).toBe('manual');
  });

  it('records manual purchases transactionally with inbound stock movements', () => {
    const suppliers = new SqliteSupplierRepository(database);
    const products = new SqliteProductRepository(database);
    const purchases = new SqlitePurchaseRepository(database);

    const supplier = suppliers.create(ACCOUNT_A, { name: 'Marmara Otokontrol' });
    const product = products.create(ACCOUNT_A, { name: 'Fren Diski', primaryCode: 'FD-500' });

    const purchase = purchases.recordPurchase(
      ACCOUNT_A,
      {
        supplierId: supplier.id,
        productId: product.id,
        purchaseDate: '2026-09-10',
        quantity: '4',
        unit: 'adet',
        unitPrice: '100.00',
        currency: 'EUR',
        notes: 'İlk parti'
      },
      '40.0000'
    );

    expect(purchase.totalPrice).toBe('400.00');
    expect(purchase.unitPriceTry).toBe('4000.0000');
    expect(purchase.totalPriceTry).toBe('16000.00');

    // Verify inbound stock movement was generated
    const movement = database.connection.prepare(
      'SELECT * FROM stock_movements WHERE account_id = ? AND product_id = ? AND movement_type = ?'
    ).get(ACCOUNT_A, product.id, 'purchase') as Record<string, unknown> | undefined;

    expect(movement).toBeDefined();
    expect(movement?.quantity).toBe('4');
    expect(movement?.manual_purchase_id).toBe(purchase.id);

    // Second purchase with price comparison
    const purchase2 = purchases.recordPurchase(
      ACCOUNT_A,
      {
        supplierId: supplier.id,
        productId: product.id,
        purchaseDate: '2026-09-14',
        quantity: '2',
        unitPrice: '120.00',
        currency: 'EUR'
      },
      '42.0000'
    );

    const history = purchases.getPurchasesByProduct(ACCOUNT_A, product.id);
    expect(history).toHaveLength(2);
    // Most recent is first
    expect(history[0]?.id).toBe(purchase2.id);
    expect(history[0]?.comparison).toBeDefined();
    // 100 EUR -> 120 EUR = +20%
    expect(history[0]?.comparison?.percentageChange).toBe('20.00');
    expect(history[0]?.comparison?.direction).toBe('up');
    expect(history[0]?.comparison?.warning).toBe(true);

    // Older purchase has no comparison
    expect(history[1]?.comparison).toBeNull();
  });

  it('rejects cross-account manual purchase insertion', () => {
    const suppliers = new SqliteSupplierRepository(database);
    const products = new SqliteProductRepository(database);
    const purchases = new SqlitePurchaseRepository(database);

    const supplier = suppliers.create(ACCOUNT_A, { name: 'Supplier A' });
    const product = products.create(ACCOUNT_B, { name: 'Product B' });

    expect(() => purchases.recordPurchase(
      ACCOUNT_A,
      {
        supplierId: supplier.id,
        productId: product.id,
        purchaseDate: '2026-09-14',
        quantity: '1',
        unitPrice: '10.00',
        currency: 'TRY'
      },
      '1.0000'
    )).toThrow(/not found/);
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

  it('persists incomplete review rows but rejects incomplete confirmation', () => {
    const suppliers = new SqliteSupplierRepository(database);
    const supplier = suppliers.create(ACCOUNT_A, { name: 'Review Supplier' });
    const now = new Date().toISOString();
    const invoiceId = '30000000-0000-4000-8000-000000000001';
    const itemId = '30000000-0000-4000-8000-000000000002';

    database.connection.prepare(`
      INSERT INTO invoices(id, account_id, supplier_id, status, created_at, updated_at)
      VALUES (?, ?, ?, 'needs_review', ?, ?)
    `).run(invoiceId, ACCOUNT_A, supplier.id, now, now);
    database.connection.prepare(`
      INSERT INTO invoice_items(id, account_id, invoice_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(itemId, ACCOUNT_A, invoiceId, now, now);

    const reviewRow = database.connection.prepare(
      'SELECT raw_product_name, quantity, unit_price, currency FROM invoice_items WHERE id = ?'
    ).get(itemId);
    expect(reviewRow).toEqual({ raw_product_name: null, quantity: null, unit_price: null, currency: null });
    expect(() => database.connection.prepare(
      "UPDATE invoices SET status = 'confirmed' WHERE account_id = ? AND id = ?"
    ).run(ACCOUNT_A, invoiceId)).toThrow(/incomplete/);

    database.connection.prepare(`
      UPDATE invoice_items
      SET raw_product_name = 'Brake Pad', quantity = '2', unit_price = '8.50', currency = 'EUR'
      WHERE account_id = ? AND id = ?
    `).run(ACCOUNT_A, itemId);
    expect(() => database.connection.prepare(
      "UPDATE invoices SET status = 'confirmed' WHERE account_id = ? AND id = ?"
    ).run(ACCOUNT_A, invoiceId)).not.toThrow();
  });

  it('manages invoice upload, review editing, deduplication, and atomic confirmation', () => {
    const suppliers = new SqliteSupplierRepository(database);
    const invoiceRepo = new SqliteInvoiceRepository(database);
    const purchaseRepo = new SqlitePurchaseRepository(database);

    const supplier = suppliers.create(ACCOUNT_A, { name: 'Fatura Tedarikcisi' });
    const pdfHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

    // 1. Upload invoice
    const invoice = invoiceRepo.uploadInvoice(ACCOUNT_A, {
      supplierId: supplier.id,
      invoiceNumber: 'FAT-2026-001',
      invoiceDate: '2026-09-14',
      currency: 'TRY',
      pdfReference: 'data/uploads/invoices/fat-001.pdf',
      pdfHash,
      initialItems: [
        {
          rawProductName: 'Debriyaj Seti',
          rawProductCode: 'DS-100',
          quantity: '2',
          unit: 'adet',
          unitPrice: '1500.00',
          currency: 'TRY'
        }
      ]
    });

    expect(invoice.status).toBe('needs_review');
    expect(invoice.itemsCount).toBe(1);

    // 2. Reject duplicate pdfHash upload
    expect(() => invoiceRepo.uploadInvoice(ACCOUNT_A, {
      pdfReference: 'data/uploads/invoices/duplicate.pdf',
      pdfHash
    })).toThrow();

    // 3. Add second review item with incomplete fields
    const draftItem = invoiceRepo.addItem(ACCOUNT_A, invoice.id, {
      rawProductName: 'Volan Bilyasi'
      // quantity and unitPrice are missing
    });

    // 4. Confirmation should fail while items are incomplete
    expect(() => invoiceRepo.confirmInvoice(ACCOUNT_A, invoice.id)).toThrow();

    // 5. Update draft item with valid business fields
    invoiceRepo.updateItem(ACCOUNT_A, invoice.id, draftItem.id, {
      quantity: '1',
      unit: 'adet',
      unitPrice: '500.00',
      currency: 'TRY'
    });

    // 6. Confirm invoice atomically
    const result = invoiceRepo.confirmInvoice(ACCOUNT_A, invoice.id);
    expect(result.status).toBe('confirmed');
    expect(result.confirmedItemsCount).toBe(2);
    expect(result.stockMovementsCreated).toBe(2);

    // 7. Verify invoice state is confirmed
    const confirmedInvoice = invoiceRepo.getInvoiceById(ACCOUNT_A, invoice.id);
    expect(confirmedInvoice?.status).toBe('confirmed');

    // 8. Verify confirmed invoice items flow into purchase history
    const purchases = purchaseRepo.getPurchasesBySupplier(ACCOUNT_A, supplier.id);
    expect(purchases.length).toBeGreaterThanOrEqual(2);
    expect(purchases.some((p) => p.productName === 'Debriyaj Seti')).toBe(true);
    expect(purchases.some((p) => p.productName === 'Volan Bilyasi')).toBe(true);
  });
});
