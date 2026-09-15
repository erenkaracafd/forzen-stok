import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  confirmInvoiceResultSchema,
  confirmableInvoiceItemSchema,
  currencyRateRecordSchema,
  invoiceItemReviewSchema,
  invoiceSchema,
  invoiceWithItemsSchema,
  productSchema,
  purchaseRecordSchema,
  purchaseRecordWithComparisonSchema,
  supplierProductSchema,
  supplierSchema,
  type ConfirmInvoiceResult,
  type CreateInvoiceItemInput,
  type CreateManualPurchase,
  type CreateProduct,
  type CreateSupplier,
  type CreateSupplierProduct,
  type Currency,
  type CurrencyRateRecord,
  type CurrencyRateSource,
  type Invoice,
  type InvoiceItemReview,
  type InvoiceStatus,
  type InvoiceWithItems,
  type Product,
  type PurchaseRecord,
  type PurchaseRecordWithComparison,
  type Supplier,
  type SupplierProduct,
  type UpdateInvoiceItemInput,
  type UpdateInvoiceMetadata,
  type UpdateProduct,
  type UpdateSupplier
} from '@peder/contracts';
import {
  comparePrices,
  getFallbackRate,
  multiplyDecimals,
  type CurrencyRateRepository,
  type InvoiceRepository,
  type ProductRepository,
  type PurchaseRepository,
  type SupplierProductRepository,
  type SupplierRepository,
  type UploadInvoiceData
} from '@peder/domain';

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
    archived: Boolean(row.archived),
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

function supplierProductFromRow(row: Row): SupplierProduct {
  return supplierProductSchema.parse({
    id: row.id,
    accountId: row.account_id,
    supplierId: row.supplier_id,
    canonicalProductId: row.canonical_product_id,
    supplierProductCode: row.supplier_product_code,
    supplierProductName: row.supplier_product_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function parseWarnings(raw: unknown): string[] {
  try {
    return JSON.parse(String(raw ?? '[]')) as string[];
  } catch {
    return [];
  }
}

function invoiceItemFromRow(row: Row): InvoiceItemReview {
  const warnings = parseWarnings(row.warnings_json);

  return invoiceItemReviewSchema.parse({
    id: row.id,
    invoiceId: row.invoice_id,
    supplierProductId: row.supplier_product_id ?? null,
    canonicalProductId: row.canonical_product_id ?? null,
    rawProductCode: row.raw_product_code ?? null,
    rawProductName: row.raw_product_name ?? null,
    quantity: row.quantity !== null ? String(row.quantity) : null,
    unit: row.unit ?? null,
    grossUnitPrice: row.gross_unit_price !== null ? String(row.gross_unit_price) : null,
    unitPrice: row.unit_price !== null ? String(row.unit_price) : null,
    currency: row.currency ?? null,
    discount: null,
    vat: null,
    netUnitCost: row.net_unit_cost !== null ? String(row.net_unit_cost) : null,
    exchangeRate: row.exchange_rate !== null ? String(row.exchange_rate) : null,
    unitCostTry: row.unit_cost_try !== null ? String(row.unit_cost_try) : null,
    confidence: row.confidence !== null ? Number(row.confidence) : null,
    warnings
  });
}

function invoiceFromRow(row: Row): Invoice {
  const warnings = parseWarnings(row.warnings_json);

  return invoiceSchema.parse({
    id: row.id,
    accountId: row.account_id,
    supplierId: row.supplier_id ?? null,
    supplierName: row.supplier_name ?? null,
    invoiceNumber: row.invoice_number ?? null,
    invoiceDate: row.invoice_date ?? null,
    pdfReference: row.pdf_reference ?? null,
    pdfHash: row.pdf_hash ?? null,
    currency: row.currency ?? null,
    parserType: row.parser_type ?? null,
    parserVersion: row.parser_version ?? null,
    status: row.status,
    confidence: row.confidence !== null ? Number(row.confidence) : null,
    warnings,
    archivedAt: row.archived_at ?? null,
    version: Number(row.version ?? 1),
    itemsCount: Number(row.items_count ?? 0),
    totalAmount: row.total_amount !== null ? String(row.total_amount) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function purchaseRecordFromRow(row: Row): PurchaseRecord {
  return purchaseRecordSchema.parse({
    id: row.id,
    accountId: row.account_id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    productId: row.product_id,
    productName: row.product_name,
    purchaseDate: row.purchase_date,
    invoiceNumber: row.invoice_number ?? null,
    quantity: String(row.quantity),
    unit: row.unit ?? null,
    unitPrice: String(row.unit_price),
    currency: row.currency,
    exchangeRate: String(row.exchange_rate ?? '1.0000'),
    unitPriceTry: String(row.unit_price_try ?? row.unit_price),
    totalPrice: String(row.total_price),
    totalPriceTry: String(row.total_price_try),
    notes: row.notes ?? null,
    sourceType: row.source_type ?? 'manual',
    sourceId: row.source_id ?? row.id,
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
    return this.getById(accountId, id, true)!;
  }

  search(accountId: string, query: string, limit = 50): Supplier[] {
    const pattern = `%${query.trim()}%`;
    const rows = this.db.connection.prepare(`
      SELECT * FROM suppliers
      WHERE account_id = ? AND archived = 0 AND (name LIKE ? OR COALESCE(tax_number, '') LIKE ?)
      ORDER BY name COLLATE NOCASE LIMIT ?
    `).all(accountId, pattern, pattern, limit) as Row[];
    return rows.map(supplierFromRow);
  }

  getById(accountId: string, id: string, includeArchived = false): Supplier | null {
    const query = includeArchived
      ? 'SELECT * FROM suppliers WHERE account_id = ? AND id = ?'
      : 'SELECT * FROM suppliers WHERE account_id = ? AND id = ? AND archived = 0';
    const row = this.db.connection.prepare(query).get(accountId, id) as Row | undefined;
    return row ? supplierFromRow(row) : null;
  }

  update(accountId: string, id: string, input: UpdateSupplier): Supplier {
    const existing = this.getById(accountId, id, true);
    if (!existing) {
      throw new Error(`Supplier with id ${id} not found.`);
    }

    const now = new Date().toISOString();
    const name = input.name !== undefined ? input.name.trim() : existing.name;
    const taxNumber = input.taxNumber !== undefined ? input.taxNumber : existing.taxNumber;
    const parserType = input.parserType !== undefined ? input.parserType : existing.parserType;
    const notes = input.notes !== undefined ? input.notes : existing.notes;
    const archived = input.archived !== undefined ? (input.archived ? 1 : 0) : (existing.archived ? 1 : 0);

    this.db.connection.prepare(`
      UPDATE suppliers
      SET name = ?, tax_number = ?, parser_type = ?, notes = ?, archived = ?, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(name, taxNumber, parserType, notes, archived, now, accountId, id);

    return this.getById(accountId, id, true)!;
  }

  archive(accountId: string, id: string): void {
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      UPDATE suppliers SET archived = 1, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(now, accountId, id);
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
    return this.getById(accountId, id, true)!;
  }

  search(accountId: string, query: string, limit = 50): Product[] {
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

  getById(accountId: string, id: string, includeArchived = false): Product | null {
    const query = includeArchived
      ? 'SELECT * FROM canonical_products WHERE account_id = ? AND id = ?'
      : 'SELECT * FROM canonical_products WHERE account_id = ? AND id = ? AND archived = 0';
    const row = this.db.connection.prepare(query).get(accountId, id) as Row | undefined;
    return row ? productFromRow(row) : null;
  }

  update(accountId: string, id: string, input: UpdateProduct): Product {
    const existing = this.getById(accountId, id, true);
    if (!existing) {
      throw new Error(`Product with id ${id} not found.`);
    }

    const now = new Date().toISOString();
    const name = input.name !== undefined ? input.name.trim() : existing.name;
    const primaryCode = input.primaryCode !== undefined ? input.primaryCode : existing.primaryCode;
    const aliases = input.aliases !== undefined ? input.aliases : existing.aliases;
    const archived = input.archived !== undefined ? (input.archived ? 1 : 0) : (existing.archived ? 1 : 0);

    this.db.connection.prepare(`
      UPDATE canonical_products
      SET name = ?, primary_code = ?, aliases_json = ?, archived = ?, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(name, primaryCode, JSON.stringify(aliases), archived, now, accountId, id);

    return this.getById(accountId, id, true)!;
  }

  archive(accountId: string, id: string): void {
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      UPDATE canonical_products SET archived = 1, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(now, accountId, id);
  }
}

export class SqliteSupplierProductRepository implements SupplierProductRepository {
  constructor(private readonly db: AppDatabase) {}

  create(accountId: string, input: CreateSupplierProduct): SupplierProduct {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      INSERT INTO supplier_products(
        id, account_id, supplier_id, canonical_product_id,
        supplier_product_code, supplier_product_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      accountId,
      input.supplierId,
      input.canonicalProductId ?? null,
      input.supplierProductCode.trim(),
      input.supplierProductName.trim(),
      now,
      now
    );
    return this.getById(accountId, id)!;
  }

  findBySupplier(accountId: string, supplierId: string): SupplierProduct[] {
    const rows = this.db.connection.prepare(`
      SELECT * FROM supplier_products
      WHERE account_id = ? AND supplier_id = ?
      ORDER BY supplier_product_name COLLATE NOCASE
    `).all(accountId, supplierId) as Row[];
    return rows.map(supplierProductFromRow);
  }

  findByProduct(accountId: string, productId: string): SupplierProduct[] {
    const rows = this.db.connection.prepare(`
      SELECT * FROM supplier_products
      WHERE account_id = ? AND canonical_product_id = ?
      ORDER BY supplier_product_name COLLATE NOCASE
    `).all(accountId, productId) as Row[];
    return rows.map(supplierProductFromRow);
  }

  getById(accountId: string, id: string): SupplierProduct | null {
    const row = this.db.connection.prepare(
      'SELECT * FROM supplier_products WHERE account_id = ? AND id = ?'
    ).get(accountId, id) as Row | undefined;
    return row ? supplierProductFromRow(row) : null;
  }

  delete(accountId: string, id: string): void {
    this.db.connection.prepare(
      'DELETE FROM supplier_products WHERE account_id = ? AND id = ?'
    ).run(accountId, id);
  }

  updateCanonicalProduct(accountId: string, id: string, canonicalProductId: string | null): SupplierProduct {
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      UPDATE supplier_products
      SET canonical_product_id = ?, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(canonicalProductId, now, accountId, id);
    return this.getById(accountId, id)!;
  }
}

export class SqliteCurrencyRateRepository implements CurrencyRateRepository {
  constructor(private readonly db: AppDatabase) {}

  getRate(accountId: string, from: Currency, to: Currency, date: string): CurrencyRateRecord | null {
    if (from === to) {
      return {
        rateDate: date,
        baseCurrency: from,
        quoteCurrency: to,
        rate: '1.0000',
        source: 'fixed',
        retrievedAt: new Date().toISOString()
      };
    }

    const row = this.db.connection.prepare(`
      SELECT * FROM currency_rates
      WHERE account_id = ? AND rate_date = ? AND base_currency = ? AND quote_currency = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(accountId, date, from, to) as Row | undefined;

    if (!row) return null;

    return currencyRateRecordSchema.parse({
      id: row.id,
      rateDate: row.rate_date,
      baseCurrency: row.base_currency,
      quoteCurrency: row.quote_currency,
      rate: row.rate,
      source: row.source,
      retrievedAt: row.retrieved_at
    });
  }

  saveRate(accountId: string, record: {
    rateDate: string;
    baseCurrency: Currency;
    quoteCurrency: Currency;
    rate: string;
    source: CurrencyRateSource;
  }): CurrencyRateRecord {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      INSERT INTO currency_rates(id, account_id, rate_date, base_currency, quote_currency, rate, source, retrieved_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(account_id, rate_date, base_currency, quote_currency, source) DO UPDATE SET
        rate = excluded.rate,
        retrieved_at = excluded.retrieved_at
    `).run(id, accountId, record.rateDate, record.baseCurrency, record.quoteCurrency, record.rate, record.source, now, now);

    return this.getRate(accountId, record.baseCurrency, record.quoteCurrency, record.rateDate)!;
  }
}

export class SqlitePurchaseRepository implements PurchaseRepository {
  constructor(private readonly db: AppDatabase) {}

  recordPurchase(
    accountId: string,
    input: CreateManualPurchase,
    exchangeRate: string
  ): PurchaseRecord {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();

    const supplierRow = this.db.connection.prepare(
      'SELECT name FROM suppliers WHERE account_id = ? AND id = ? AND archived = 0'
    ).get(accountId, input.supplierId) as { name: string } | undefined;
    if (!supplierRow) {
      throw new Error(`Active supplier with id ${input.supplierId} not found in this account.`);
    }

    const productRow = this.db.connection.prepare(
      'SELECT name FROM canonical_products WHERE account_id = ? AND id = ? AND archived = 0'
    ).get(accountId, input.productId) as { name: string } | undefined;
    if (!productRow) {
      throw new Error(`Active product with id ${input.productId} not found in this account.`);
    }

    const effectiveRate = input.currency === 'TRY' ? '1.0000' : exchangeRate;
    const unitPriceTry = multiplyDecimals(input.unitPrice, effectiveRate, 4);
    const totalPrice = multiplyDecimals(input.quantity, input.unitPrice, 2);
    const totalPriceTry = multiplyDecimals(input.quantity, unitPriceTry, 2);

    this.db.connection.exec('BEGIN IMMEDIATE');
    try {
      this.db.connection.prepare(`
        INSERT INTO manual_purchases(
          id, account_id, supplier_id, product_id, purchase_date, invoice_number,
          quantity, unit, unit_price, currency, exchange_rate, unit_price_try,
          total_price, total_price_try, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        accountId,
        input.supplierId,
        input.productId,
        input.purchaseDate,
        input.invoiceNumber?.trim() || null,
        input.quantity,
        input.unit?.trim() || null,
        input.unitPrice,
        input.currency,
        effectiveRate,
        unitPriceTry,
        totalPrice,
        totalPriceTry,
        input.notes?.trim() || null,
        now,
        now
      );

      const movementId = randomUUID();
      const movementNote = `Manuel alış - Tedarikçi: ${supplierRow.name}${input.invoiceNumber ? ` (Fatura: ${input.invoiceNumber})` : ''}`;
      this.db.connection.prepare(`
        INSERT INTO stock_movements(
          id, account_id, product_id, manual_purchase_id, movement_type,
          quantity, movement_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, ?, ?)
      `).run(
        movementId,
        accountId,
        input.productId,
        id,
        input.quantity,
        input.purchaseDate,
        movementNote,
        now,
        now
      );

      this.db.connection.exec('COMMIT');
    } catch (error) {
      this.db.connection.exec('ROLLBACK');
      throw error;
    }

    return this.getPurchaseById(accountId, id)!;
  }

  getPurchaseById(accountId: string, id: string): PurchaseRecord | null {
    const row = this.db.connection.prepare(`
      SELECT mp.*, s.name AS supplier_name, p.name AS product_name, 'manual' AS source_type, mp.id AS source_id
      FROM manual_purchases mp
      JOIN suppliers s ON s.account_id = mp.account_id AND s.id = mp.supplier_id
      JOIN canonical_products p ON p.account_id = mp.account_id AND p.id = mp.product_id
      WHERE mp.account_id = ? AND mp.id = ? AND mp.archived = 0
    `).get(accountId, id) as Row | undefined;

    return row ? purchaseRecordFromRow(row) : null;
  }

  getPurchasesByProduct(accountId: string, productId: string, limit = 50): PurchaseRecordWithComparison[] {
    // Combine manual purchases and confirmed invoice items
    const manualRows = this.db.connection.prepare(`
      SELECT mp.*, s.name AS supplier_name, p.name AS product_name, 'manual' AS source_type, mp.id AS source_id
      FROM manual_purchases mp
      JOIN suppliers s ON s.account_id = mp.account_id AND s.id = mp.supplier_id
      JOIN canonical_products p ON p.account_id = mp.account_id AND p.id = mp.product_id
      WHERE mp.account_id = ? AND mp.product_id = ? AND mp.archived = 0
    `).all(accountId, productId) as Row[];

    const invoiceRows = this.db.connection.prepare(`
      SELECT
        ii.id, ii.account_id, inv.supplier_id, COALESCE(s.name, 'Bilinmeyen Tedarikçi') AS supplier_name,
        COALESCE(ii.canonical_product_id, sp.canonical_product_id) AS product_id,
        p.name AS product_name,
        COALESCE(inv.invoice_date, substr(inv.created_at, 1, 10)) AS purchase_date,
        inv.invoice_number,
        ii.quantity, ii.unit, ii.unit_price, ii.currency,
        COALESCE(ii.exchange_rate, '1.0000') AS exchange_rate,
        COALESCE(ii.unit_cost_try, ii.unit_price) AS unit_price_try,
        ROUND(CAST(ii.quantity AS REAL) * CAST(ii.unit_price AS REAL), 2) AS total_price,
        ROUND(CAST(ii.quantity AS REAL) * CAST(COALESCE(ii.unit_cost_try, ii.unit_price) AS REAL), 2) AS total_price_try,
        'Fatura Kalemi' AS notes,
        'invoice' AS source_type, ii.id AS source_id,
        inv.created_at, inv.updated_at
      FROM invoice_items ii
      JOIN invoices inv ON inv.account_id = ii.account_id AND inv.id = ii.invoice_id
      LEFT JOIN suppliers s ON s.account_id = inv.account_id AND s.id = inv.supplier_id
      LEFT JOIN supplier_products sp ON sp.account_id = ii.account_id AND sp.id = ii.supplier_product_id
      JOIN canonical_products p ON p.account_id = ii.account_id AND p.id = COALESCE(ii.canonical_product_id, sp.canonical_product_id)
      WHERE ii.account_id = ?
        AND COALESCE(ii.canonical_product_id, sp.canonical_product_id) = ?
        AND inv.status = 'confirmed'
    `).all(accountId, productId) as Row[];

    const allRecords = [...manualRows, ...invoiceRows].map(purchaseRecordFromRow);
    allRecords.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt));
    const records = allRecords.slice(0, limit);

    return records.map((record, index) => {
      const preceding = records[index + 1];
      if (!preceding) {
        return { ...record, comparison: null };
      }

      const comparison = comparePrices({
        previousUnitPrice: preceding.unitPrice,
        currentUnitPrice: record.unitPrice,
        currency: record.currency,
        previousExchangeRate: preceding.exchangeRate,
        currentExchangeRate: record.exchangeRate
      });

      return purchaseRecordWithComparisonSchema.parse({
        ...record,
        comparison
      });
    });
  }

  getPurchasesBySupplier(accountId: string, supplierId: string, limit = 50): PurchaseRecord[] {
    const manualRows = this.db.connection.prepare(`
      SELECT mp.*, s.name AS supplier_name, p.name AS product_name, 'manual' AS source_type, mp.id AS source_id
      FROM manual_purchases mp
      JOIN suppliers s ON s.account_id = mp.account_id AND s.id = mp.supplier_id
      JOIN canonical_products p ON p.account_id = mp.account_id AND p.id = mp.product_id
      WHERE mp.account_id = ? AND mp.supplier_id = ? AND mp.archived = 0
    `).all(accountId, supplierId) as Row[];

    const invoiceRows = this.db.connection.prepare(`
      SELECT
        ii.id, ii.account_id, inv.supplier_id, COALESCE(s.name, 'Bilinmeyen Tedarikçi') AS supplier_name,
        COALESCE(ii.canonical_product_id, sp.canonical_product_id) AS product_id,
        COALESCE(p.name, ii.raw_product_name, 'Ürün') AS product_name,
        COALESCE(inv.invoice_date, substr(inv.created_at, 1, 10)) AS purchase_date,
        inv.invoice_number,
        ii.quantity, ii.unit, ii.unit_price, ii.currency,
        COALESCE(ii.exchange_rate, '1.0000') AS exchange_rate,
        COALESCE(ii.unit_cost_try, ii.unit_price) AS unit_price_try,
        ROUND(CAST(ii.quantity AS REAL) * CAST(ii.unit_price AS REAL), 2) AS total_price,
        ROUND(CAST(ii.quantity AS REAL) * CAST(COALESCE(ii.unit_cost_try, ii.unit_price) AS REAL), 2) AS total_price_try,
        'Fatura Kalemi' AS notes,
        'invoice' AS source_type, ii.id AS source_id,
        inv.created_at, inv.updated_at
      FROM invoice_items ii
      JOIN invoices inv ON inv.account_id = ii.account_id AND inv.id = ii.invoice_id
      LEFT JOIN suppliers s ON s.account_id = inv.account_id AND s.id = inv.supplier_id
      LEFT JOIN supplier_products sp ON sp.account_id = ii.account_id AND sp.id = ii.supplier_product_id
      LEFT JOIN canonical_products p ON p.account_id = ii.account_id AND p.id = COALESCE(ii.canonical_product_id, sp.canonical_product_id)
      WHERE ii.account_id = ?
        AND inv.supplier_id = ?
        AND inv.status = 'confirmed'
    `).all(accountId, supplierId) as Row[];

    const allRecords = [...manualRows, ...invoiceRows].map(purchaseRecordFromRow);
    allRecords.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt));
    return allRecords.slice(0, limit);
  }

  getLatestPurchaseForProduct(accountId: string, productId: string): PurchaseRecord | null {
    const rows = this.getPurchasesByProduct(accountId, productId, 1);
    return rows[0] ?? null;
  }

  listRecentPurchases(accountId: string, limit = 50): PurchaseRecord[] {
    const rows = this.db.connection.prepare(`
      SELECT mp.*, s.name AS supplier_name, p.name AS product_name, 'manual' AS source_type, mp.id AS source_id
      FROM manual_purchases mp
      JOIN suppliers s ON s.account_id = mp.account_id AND s.id = mp.supplier_id
      JOIN canonical_products p ON p.account_id = mp.account_id AND p.id = mp.product_id
      WHERE mp.account_id = ? AND mp.archived = 0
      ORDER BY mp.purchase_date DESC, mp.created_at DESC
      LIMIT ?
    `).all(accountId, limit) as Row[];

    return rows.map(purchaseRecordFromRow);
  }
}

export class SqliteInvoiceRepository implements InvoiceRepository {
  constructor(private readonly db: AppDatabase) {}

  uploadInvoice(accountId: string, input: UploadInvoiceData): Invoice {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.connection.prepare(`
      INSERT INTO invoices(
        id, account_id, supplier_id, invoice_number, invoice_date,
        pdf_reference, pdf_hash, currency, status, parser_type, parser_version,
        confidence, warnings_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'needs_review', ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      accountId,
      input.supplierId ?? null,
      input.invoiceNumber?.trim() || null,
      input.invoiceDate ?? null,
      input.pdfReference,
      input.pdfHash,
      input.currency ?? null,
      input.parserType ?? null,
      input.parserVersion ?? null,
      input.confidence ?? null,
      JSON.stringify(input.warnings ?? []),
      now,
      now
    );

    if (input.initialItems && input.initialItems.length > 0) {
      for (const item of input.initialItems) {
        this.addItem(accountId, id, item);
      }
    }

    return this.getInvoiceById(accountId, id)!;
  }

  getInvoiceById(accountId: string, id: string): InvoiceWithItems | null {
    const row = this.db.connection.prepare(`
      SELECT inv.*, s.name AS supplier_name,
        (SELECT COUNT(*) FROM invoice_items WHERE account_id = inv.account_id AND invoice_id = inv.id) AS items_count,
        (SELECT ROUND(SUM(CAST(quantity AS REAL) * CAST(unit_price AS REAL)), 2) FROM invoice_items WHERE account_id = inv.account_id AND invoice_id = inv.id AND quantity IS NOT NULL AND unit_price IS NOT NULL) AS total_amount
      FROM invoices inv
      LEFT JOIN suppliers s ON s.account_id = inv.account_id AND s.id = inv.supplier_id
      WHERE inv.account_id = ? AND inv.id = ?
    `).get(accountId, id) as Row | undefined;

    if (!row) return null;

    const baseInvoice = invoiceFromRow(row);

    const itemRows = this.db.connection.prepare(`
      SELECT * FROM invoice_items
      WHERE account_id = ? AND invoice_id = ?
      ORDER BY created_at ASC
    `).all(accountId, id) as Row[];

    const items = itemRows.map(invoiceItemFromRow);

    return invoiceWithItemsSchema.parse({
      ...baseInvoice,
      items
    });
  }

  listInvoices(accountId: string, status?: InvoiceStatus): Invoice[] {
    let query = `
      SELECT inv.*, s.name AS supplier_name,
        (SELECT COUNT(*) FROM invoice_items WHERE account_id = inv.account_id AND invoice_id = inv.id) AS items_count,
        (SELECT ROUND(SUM(CAST(quantity AS REAL) * CAST(unit_price AS REAL)), 2) FROM invoice_items WHERE account_id = inv.account_id AND invoice_id = inv.id AND quantity IS NOT NULL AND unit_price IS NOT NULL) AS total_amount
      FROM invoices inv
      LEFT JOIN suppliers s ON s.account_id = inv.account_id AND s.id = inv.supplier_id
      WHERE inv.account_id = ?
    `;
    const params: SqlValue[] = [accountId];

    if (status) {
      query += ' AND inv.status = ?';
      params.push(status);
    } else {
      query += " AND inv.status != 'archived'";
    }

    query += ' ORDER BY inv.created_at DESC';

    const rows = this.db.connection.prepare(query).all(...params) as Row[];
    return rows.map(invoiceFromRow);
  }

  updateMetadata(accountId: string, id: string, input: UpdateInvoiceMetadata): Invoice {
    const now = new Date().toISOString();
    const existing = this.getInvoiceById(accountId, id);
    if (!existing) throw new Error(`Invoice with id ${id} not found.`);

    const supplierId = input.supplierId !== undefined ? input.supplierId : existing.supplierId;
    const invoiceNumber = input.invoiceNumber !== undefined ? input.invoiceNumber : existing.invoiceNumber;
    const invoiceDate = input.invoiceDate !== undefined ? input.invoiceDate : existing.invoiceDate;
    const currency = input.currency !== undefined ? input.currency : existing.currency;

    this.db.connection.prepare(`
      UPDATE invoices
      SET supplier_id = ?, invoice_number = ?, invoice_date = ?, currency = ?, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(supplierId, invoiceNumber, invoiceDate, currency, now, accountId, id);

    return this.getInvoiceById(accountId, id)!;
  }

  updateItem(accountId: string, invoiceId: string, itemId: string, input: UpdateInvoiceItemInput): InvoiceItemReview {
    const now = new Date().toISOString();
    const row = this.db.connection.prepare(
      'SELECT * FROM invoice_items WHERE account_id = ? AND invoice_id = ? AND id = ?'
    ).get(accountId, invoiceId, itemId) as Row | undefined;
    if (!row) throw new Error(`Invoice item ${itemId} not found.`);

    const existing = invoiceItemFromRow(row);
    const rawProductName = input.rawProductName !== undefined ? input.rawProductName : existing.rawProductName;
    const rawProductCode = input.rawProductCode !== undefined ? input.rawProductCode : existing.rawProductCode;
    const quantity = input.quantity !== undefined ? input.quantity : existing.quantity;
    const unit = input.unit !== undefined ? input.unit : existing.unit;
    const unitPrice = input.unitPrice !== undefined ? input.unitPrice : existing.unitPrice;
    const currency = input.currency !== undefined ? input.currency : existing.currency;
    const canonicalProductId = input.canonicalProductId !== undefined ? input.canonicalProductId : (row.canonical_product_id as string | null);
    const supplierProductId = input.supplierProductId !== undefined ? input.supplierProductId : existing.supplierProductId;

    this.db.connection.prepare(`
      UPDATE invoice_items
      SET raw_product_name = ?, raw_product_code = ?, quantity = ?, unit = ?, unit_price = ?,
          currency = ?, canonical_product_id = ?, supplier_product_id = ?, version = version + 1, updated_at = ?
      WHERE account_id = ? AND invoice_id = ? AND id = ?
    `).run(
      rawProductName,
      rawProductCode,
      quantity,
      unit,
      unitPrice,
      currency,
      canonicalProductId ?? null,
      supplierProductId ?? null,
      now,
      accountId,
      invoiceId,
      itemId
    );

    const updatedRow = this.db.connection.prepare(
      'SELECT * FROM invoice_items WHERE account_id = ? AND id = ?'
    ).get(accountId, itemId) as Row;
    return invoiceItemFromRow(updatedRow);
  }

  addItem(accountId: string, invoiceId: string, input: CreateInvoiceItemInput): InvoiceItemReview {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();

    this.db.connection.prepare(`
      INSERT INTO invoice_items(
        id, account_id, invoice_id, raw_product_name, raw_product_code,
        quantity, unit, unit_price, currency, canonical_product_id, supplier_product_id,
        confidence, warnings_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      accountId,
      invoiceId,
      input.rawProductName?.trim() || null,
      input.rawProductCode?.trim() || null,
      input.quantity ?? null,
      input.unit?.trim() || null,
      input.unitPrice ?? null,
      input.currency ?? null,
      input.canonicalProductId ?? null,
      input.supplierProductId ?? null,
      input.confidence ?? null,
      JSON.stringify(input.warnings ?? []),
      now,
      now
    );

    const row = this.db.connection.prepare(
      'SELECT * FROM invoice_items WHERE account_id = ? AND id = ?'
    ).get(accountId, id) as Row;
    return invoiceItemFromRow(row);
  }

  deleteItem(accountId: string, invoiceId: string, itemId: string): void {
    this.db.connection.prepare(
      'DELETE FROM invoice_items WHERE account_id = ? AND invoice_id = ? AND id = ?'
    ).run(accountId, invoiceId, itemId);
  }

  replaceDraftItems(accountId: string, invoiceId: string, items: CreateInvoiceItemInput[]): InvoiceWithItems {
    const invoice = this.getInvoiceById(accountId, invoiceId);
    if (!invoice) throw new Error(`Invoice ${invoiceId} not found.`);
    if (invoice.status === 'confirmed') throw new Error('Cannot replace items of a confirmed invoice.');

    this.db.connection.prepare(
      'DELETE FROM invoice_items WHERE account_id = ? AND invoice_id = ?'
    ).run(accountId, invoiceId);

    for (const item of items) {
      this.addItem(accountId, invoiceId, item);
    }

    return this.getInvoiceById(accountId, invoiceId)!;
  }

  confirmInvoice(accountId: string, id: string): ConfirmInvoiceResult {
    const invoice = this.getInvoiceById(accountId, id);
    if (!invoice) throw new Error(`Invoice ${id} not found.`);
    if (invoice.status === 'confirmed') throw new Error(`Invoice ${id} is already confirmed.`);
    if (invoice.items.length === 0) throw new Error('Cannot confirm invoice with no items.');

    const now = new Date().toISOString();

    // Begin immediate transaction for confirmation, item enrichment, and stock movements
    this.db.connection.exec('BEGIN IMMEDIATE');
    try {
      let stockMovementsCreated = 0;

      for (const item of invoice.items) {
        // Validate each item against the strict confirmation boundary contract
        const validItem = confirmableInvoiceItemSchema.parse({
          id: item.id,
          invoiceId: item.invoiceId,
          supplierProductId: item.supplierProductId ?? null,
          rawProductCode: item.rawProductCode ?? null,
          rawProductName: item.rawProductName,
          quantity: item.quantity,
          unit: item.unit ?? null,
          grossUnitPrice: item.grossUnitPrice ?? null,
          discount: null,
          vat: null,
          netUnitCost: item.netUnitCost ?? null,
          exchangeRate: item.exchangeRate ?? null,
          unitCostTry: item.unitCostTry ?? null,
          confidence: item.confidence ?? null,
          warnings: item.warnings ?? [],
          unitPrice: item.unitPrice,
          currency: item.currency
        });

        // Resolve canonical product
        let canonicalProductId = item.canonicalProductId;
        if (!canonicalProductId && item.supplierProductId) {
          const spRow = this.db.connection.prepare(
            'SELECT canonical_product_id FROM supplier_products WHERE account_id = ? AND id = ?'
          ).get(accountId, item.supplierProductId) as { canonical_product_id: string | null } | undefined;
          canonicalProductId = spRow?.canonical_product_id ?? null;
        }

        // If still not linked, find or create canonical product by name
        if (!canonicalProductId) {
          const trimmedName = validItem.rawProductName.trim();
          const existingProduct = this.db.connection.prepare(
            'SELECT id FROM canonical_products WHERE account_id = ? AND name = ? AND archived = 0'
          ).get(accountId, trimmedName) as { id: string } | undefined;

          if (existingProduct) {
            canonicalProductId = existingProduct.id;
          } else {
            canonicalProductId = randomUUID();
            this.db.connection.prepare(`
              INSERT INTO canonical_products(id, account_id, name, primary_code, aliases_json, created_at, updated_at)
              VALUES (?, ?, ?, ?, '[]', ?, ?)
            `).run(canonicalProductId, accountId, trimmedName, validItem.rawProductCode ?? null, now, now);
          }

          // Update item's canonical_product_id
          this.db.connection.prepare(
            'UPDATE invoice_items SET canonical_product_id = ? WHERE account_id = ? AND id = ?'
          ).run(canonicalProductId, accountId, item.id);
        }

        // Calculate TRY cost with exchange rate
        let exchangeRate = '1.0000';
        if (validItem.currency !== 'TRY') {
          const rateDate = invoice.invoiceDate ?? now.slice(0, 10);
          const rateRow = this.db.connection.prepare(
            'SELECT rate FROM currency_rates WHERE account_id = ? AND rate_date = ? AND base_currency = ? AND quote_currency = ?'
          ).get(accountId, rateDate, validItem.currency, 'TRY') as { rate: string } | undefined;

          exchangeRate = rateRow?.rate ?? getFallbackRate(validItem.currency, 'TRY').rate;
        }
        const unitCostTry = multiplyDecimals(validItem.unitPrice, exchangeRate, 4);

        this.db.connection.prepare(`
          UPDATE invoice_items
          SET exchange_rate = ?, unit_cost_try = ?, updated_at = ?
          WHERE account_id = ? AND id = ?
        `).run(exchangeRate, unitCostTry, now, accountId, item.id);

        // Insert inbound stock movement
        const movementId = randomUUID();
        const movementDate = invoice.invoiceDate ?? now.slice(0, 10);
        const movementNote = `Fatura onayı - Fatura No: ${invoice.invoiceNumber ?? 'Belirtilmedi'} (${validItem.rawProductName})`;

        this.db.connection.prepare(`
          INSERT INTO stock_movements(
            id, account_id, product_id, invoice_item_id, movement_type,
            quantity, movement_date, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, ?, ?)
        `).run(
          movementId,
          accountId,
          canonicalProductId,
          item.id,
          validItem.quantity,
          movementDate,
          movementNote,
          now,
          now
        );
        stockMovementsCreated++;
      }

      // Update invoice status to 'confirmed' (triggers ensure all items are complete)
      this.db.connection.prepare(`
        UPDATE invoices
        SET status = 'confirmed', version = version + 1, updated_at = ?
        WHERE account_id = ? AND id = ?
      `).run(now, accountId, id);

      this.db.connection.exec('COMMIT');

      return confirmInvoiceResultSchema.parse({
        invoiceId: id,
        status: 'confirmed',
        confirmedItemsCount: invoice.items.length,
        stockMovementsCreated
      });
    } catch (error) {
      this.db.connection.exec('ROLLBACK');
      throw error;
    }
  }

  archiveInvoice(accountId: string, id: string): void {
    const now = new Date().toISOString();
    this.db.connection.prepare(`
      UPDATE invoices SET status = 'archived', archived_at = ?, version = version + 1, updated_at = ?
      WHERE account_id = ? AND id = ?
    `).run(now, now, accountId, id);
  }
}
