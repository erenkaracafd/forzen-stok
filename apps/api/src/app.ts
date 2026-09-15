import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  type CreateInvoiceItemInput,
  createInvoiceItemInputSchema,
  createManualPurchaseSchema,
  createProductSchema,
  createSupplierProductSchema,
  createSupplierSchema,
  currencyRateQuerySchema,
  invoiceStatusSchema,
  productDetailSchema,
  reparseInvoicePayloadSchema,
  searchQuerySchema,
  setManualRateSchema,
  supplierDetailSchema,
  type SupplierProduct,
  updateInvoiceItemInputSchema,
  updateInvoiceMetadataSchema,
  updateProductSchema,
  updateSupplierSchema,
  uploadInvoicePayloadSchema,
  uuidSchema
} from '@peder/contracts';
import type { AppDatabase } from '@peder/database';
import {
  SqliteCurrencyRateRepository,
  SqliteInvoiceRepository,
  SqliteProductRepository,
  SqlitePurchaseRepository,
  SqliteSupplierProductRepository,
  SqliteSupplierRepository
} from '@peder/database';
import {
  getFallbackRate,
  type RequestIdentity
} from '@peder/domain';
import { defaultInvoiceParserEngine, type ParsedInvoiceResult } from '@peder/parser';

const identityHeadersSchema = z.object({
  'x-account-id': uuidSchema,
  'x-user-id': uuidSchema
});

const idParamSchema = z.object({
  id: uuidSchema
});

const invoiceItemParamsSchema = z.object({
  id: uuidSchema,
  itemId: uuidSchema
});

const uploadsDirectory = fileURLToPath(new URL('../../../data/uploads/invoices', import.meta.url));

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
  const supplierProducts = new SqliteSupplierProductRepository(database);
  const currencyRates = new SqliteCurrencyRateRepository(database);
  const purchases = new SqlitePurchaseRepository(database);
  const invoices = new SqliteInvoiceRepository(database);

  await app.register(cors, { origin: true });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', message: 'Request validation failed.', details: error.issues });
    }
    const coded = error as Error & { code?: string; statusCode?: number };
    if (coded.code?.startsWith('SQLITE_CONSTRAINT') || coded.message?.includes('UNIQUE constraint failed') || coded.message?.includes('SQLITE_CONSTRAINT')) {
      return reply.status(409).send({ error: 'CONFLICT', message: 'A record with the same unique value already exists.' });
    }
    return reply.status(coded.statusCode ?? 500).send({
      error: coded.code ?? 'INTERNAL_ERROR',
      message: coded.statusCode ? coded.message : (coded.message || 'An unexpected error occurred.')
    });
  });

  app.get('/health', async () => ({ status: 'ok' }));

  // Suppliers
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

  app.get('/v1/suppliers/:id', async (request, reply) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const supplier = suppliers.getById(identity.accountId, id);
    if (!supplier) {
      return reply.status(404).send({ error: 'NOT_FOUND', message: 'Supplier not found.' });
    }
    const mappedProducts = supplierProducts.findBySupplier(identity.accountId, id);
    const supplierPurchases = purchases.getPurchasesBySupplier(identity.accountId, id);
    const detail = supplierDetailSchema.parse({
      ...supplier,
      mappedProducts,
      totalPurchasesCount: supplierPurchases.length
    });
    return { data: detail };
  });

  app.put('/v1/suppliers/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const input = updateSupplierSchema.parse(request.body);
    const supplier = suppliers.update(identity.accountId, id, input);
    return { data: supplier };
  });

  app.delete('/v1/suppliers/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    suppliers.archive(identity.accountId, id);
    return { status: 'archived', id };
  });

  app.get('/v1/suppliers/:id/purchases', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const list = purchases.getPurchasesBySupplier(identity.accountId, id);
    return { data: list };
  });

  app.get('/v1/suppliers/:id/products', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const list = supplierProducts.findBySupplier(identity.accountId, id);
    return { data: list };
  });

  app.post('/v1/suppliers/:id/products', async (request, reply) => {
    const identity = readIdentity(request, database);
    const { id: supplierId } = idParamSchema.parse(request.params);
    const body = z.object({
      canonicalProductId: uuidSchema.nullable().optional(),
      supplierProductCode: z.string().trim().min(1).max(100),
      supplierProductName: z.string().trim().min(1).max(300)
    }).parse(request.body);

    const input = createSupplierProductSchema.parse({
      supplierId,
      ...body
    });
    const created = supplierProducts.create(identity.accountId, input);
    return reply.status(201).send({ data: created });
  });

  app.delete('/v1/supplier-products/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    supplierProducts.delete(identity.accountId, id);
    return { status: 'deleted', id };
  });

  // Products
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

  app.get('/v1/products/:id', async (request, reply) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const product = products.getById(identity.accountId, id);
    if (!product) {
      return reply.status(404).send({ error: 'NOT_FOUND', message: 'Product not found.' });
    }
    const mappings = supplierProducts.findByProduct(identity.accountId, id);
    const latest = purchases.getLatestPurchaseForProduct(identity.accountId, id);
    const allPurchases = purchases.getPurchasesByProduct(identity.accountId, id);
    const detail = productDetailSchema.parse({
      ...product,
      supplierMappings: mappings,
      latestPurchase: latest,
      totalPurchasesCount: allPurchases.length
    });
    return { data: detail };
  });

  app.put('/v1/products/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const input = updateProductSchema.parse(request.body);
    const product = products.update(identity.accountId, id, input);
    return { data: product };
  });

  app.delete('/v1/products/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    products.archive(identity.accountId, id);
    return { status: 'archived', id };
  });

  app.get('/v1/products/:id/purchases', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const history = purchases.getPurchasesByProduct(identity.accountId, id);
    return { data: history };
  });

  // Manual Purchases
  app.post('/v1/purchases', async (request, reply) => {
    const identity = readIdentity(request, database);
    const input = createManualPurchaseSchema.parse(request.body);

    // Determine exchange rate
    let exchangeRate = '1.0000';
    if (input.currency !== 'TRY') {
      if (input.manualExchangeRate) {
        exchangeRate = input.manualExchangeRate;
        currencyRates.saveRate(identity.accountId, {
          rateDate: input.purchaseDate,
          baseCurrency: input.currency,
          quoteCurrency: 'TRY',
          rate: exchangeRate,
          source: 'manual'
        });
      } else {
        const storedRate = currencyRates.getRate(identity.accountId, input.currency, 'TRY', input.purchaseDate);
        if (storedRate) {
          exchangeRate = storedRate.rate;
        } else {
          const fallback = getFallbackRate(input.currency, 'TRY');
          exchangeRate = fallback.rate;
        }
      }
    }

    const record = purchases.recordPurchase(identity.accountId, input, exchangeRate);
    return reply.status(201).send({ data: record });
  });

  app.get('/v1/purchases', async (request) => {
    const identity = readIdentity(request, database);
    const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query);
    const list = purchases.listRecentPurchases(identity.accountId, query.limit);
    return { data: list };
  });

function matchSupplierAndProducts(
  accountId: string,
  parsed: ParsedInvoiceResult,
  suppliers: SqliteSupplierRepository,
  supplierProducts: SqliteSupplierProductRepository
): {
  supplierId: string | null;
  items: CreateInvoiceItemInput[];
} {
  let supplierId: string | null = null;

  if (parsed.metadata.supplierTaxNumber) {
    const list = suppliers.search(accountId, parsed.metadata.supplierTaxNumber, 50);
    const matched = list.find((s) => s.taxNumber === parsed.metadata.supplierTaxNumber);
    if (matched) {
      supplierId = matched.id;
    }
  }

  if (!supplierId && parsed.metadata.supplierName) {
    const list = suppliers.search(accountId, parsed.metadata.supplierName.slice(0, 30), 50);
    if (list.length > 0) {
      const targetLower = parsed.metadata.supplierName.toLowerCase();
      const matched = list.find(
        (s) => targetLower.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(targetLower)
      );
      if (matched) {
        supplierId = matched.id;
      }
    }
  }

  let mappings: SupplierProduct[] = [];
  if (supplierId) {
    mappings = supplierProducts.findBySupplier(accountId, supplierId);
  }

  const items: CreateInvoiceItemInput[] = parsed.items.map((it) => {
    let canonicalProductId: string | null = null;
    let supplierProductId: string | null = null;

    if (mappings.length > 0) {
      const codeMatch = it.rawProductCode
        ? mappings.find((m) => m.supplierProductCode.toLowerCase() === it.rawProductCode!.toLowerCase())
        : null;

      const nameMatch = mappings.find(
        (m) => m.supplierProductName.toLowerCase() === it.rawProductName.toLowerCase()
      );

      const mapping = codeMatch ?? nameMatch;
      if (mapping) {
        supplierProductId = mapping.id;
        canonicalProductId = mapping.canonicalProductId ?? null;
      }
    }

    return {
      rawProductName: it.rawProductName,
      rawProductCode: it.rawProductCode ?? null,
      quantity: it.quantity,
      unit: it.unit ?? null,
      unitPrice: it.unitPrice,
      currency: parsed.metadata.currency ?? 'TRY',
      canonicalProductId,
      supplierProductId,
      confidence: it.confidence,
      warnings: it.warnings
    };
  });

  return { supplierId, items };
}

  // Invoices (Phase 3 & Phase 4)
  app.post('/v1/invoices/upload', async (request, reply) => {
    const identity = readIdentity(request, database);
    const input = uploadInvoicePayloadSchema.parse(request.body);

    const fileBuffer = Buffer.from(input.fileBase64, 'base64');
    const pdfHash = createHash('sha256').update(fileBuffer).digest('hex');

    // Store PDF file locally
    mkdirSync(uploadsDirectory, { recursive: true });
    const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetFile = resolve(uploadsDirectory, `${pdfHash}_${safeFileName}`);
    writeFileSync(targetFile, fileBuffer);

    let autoItems = input.initialItems;
    let autoSupplierId = input.supplierId ?? null;
    let autoInvoiceNo = input.invoiceNumber ?? null;
    let autoInvoiceDate = input.invoiceDate ?? null;
    let autoCurrency = input.currency ?? null;
    let parserType: string | null = input.parserType ?? null;
    let parserVersion: string | null = null;
    let confidence: number | null = null;
    let warnings: string[] = [];

    // If initialItems was not explicitly provided, run PDF parsing engine!
    if (!autoItems || autoItems.length === 0) {
      const parsed = await defaultInvoiceParserEngine.parse(fileBuffer, { forcedParserType: input.parserType });
      const matched = matchSupplierAndProducts(identity.accountId, parsed, suppliers, supplierProducts);

      if (!autoSupplierId && matched.supplierId) {
        autoSupplierId = matched.supplierId;
      }
      if (!autoInvoiceNo && parsed.metadata.invoiceNumber) {
        autoInvoiceNo = parsed.metadata.invoiceNumber;
      }
      if (!autoInvoiceDate && parsed.metadata.invoiceDate) {
        autoInvoiceDate = parsed.metadata.invoiceDate;
      }
      if (!autoCurrency && parsed.metadata.currency) {
        autoCurrency = parsed.metadata.currency;
      }

      parserType = parsed.metadata.parserType;
      parserVersion = parsed.metadata.parserVersion;
      confidence = parsed.metadata.confidence;
      warnings = parsed.metadata.warnings;
      autoItems = matched.items;
    }

    const pdfReference = `data/uploads/invoices/${pdfHash}_${safeFileName}`;
    const invoice = invoices.uploadInvoice(identity.accountId, {
      supplierId: autoSupplierId,
      invoiceNumber: autoInvoiceNo,
      invoiceDate: autoInvoiceDate,
      currency: autoCurrency ?? 'TRY',
      parserType,
      parserVersion,
      confidence,
      warnings,
      pdfReference,
      pdfHash,
      initialItems: autoItems
    });

    return reply.status(201).send({ data: invoice });
  });

  app.post('/v1/invoices/:id/reparse', async (request, reply) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const payload = reparseInvoicePayloadSchema.parse(request.body ?? {});

    const invoice = invoices.getInvoiceById(identity.accountId, id);
    if (!invoice) {
      return reply.status(404).send({ error: 'NOT_FOUND', message: 'Fatura bulunamadı.' });
    }
    if (invoice.status === 'confirmed') {
      return reply.status(400).send({ error: 'ALREADY_CONFIRMED', message: 'Onaylanmış faturalar yeniden ayrıştırılamaz.' });
    }
    if (!invoice.pdfReference) {
      return reply.status(400).send({ error: 'NO_PDF', message: 'Fatura PDF referansı bulunamadı.' });
    }

    const filePath = resolve(invoice.pdfReference);
    if (!existsSync(filePath)) {
      return reply.status(404).send({ error: 'FILE_NOT_FOUND', message: 'PDF dosyası diskte bulunamadı.' });
    }

    const fileBuffer = readFileSync(filePath);
    const parsed = await defaultInvoiceParserEngine.parse(fileBuffer, { forcedParserType: payload.parserType });
    const matched = matchSupplierAndProducts(identity.accountId, parsed, suppliers, supplierProducts);

    const updated = invoices.replaceDraftItems(identity.accountId, id, matched.items);
    return { data: updated };
  });

  app.get('/v1/invoices', async (request) => {
    const identity = readIdentity(request, database);
    const query = z.object({ status: invoiceStatusSchema.optional() }).parse(request.query);
    const list = invoices.listInvoices(identity.accountId, query.status);
    return { data: list };
  });

  app.get('/v1/invoices/:id', async (request, reply) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const invoice = invoices.getInvoiceById(identity.accountId, id);
    if (!invoice) {
      return reply.status(404).send({ error: 'NOT_FOUND', message: 'Fatura bulunamadı.' });
    }
    return { data: invoice };
  });

  app.put('/v1/invoices/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const input = updateInvoiceMetadataSchema.parse(request.body);
    const updated = invoices.updateMetadata(identity.accountId, id, input);
    return { data: updated };
  });

  app.post('/v1/invoices/:id/items', async (request, reply) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const input = createInvoiceItemInputSchema.parse(request.body);
    const item = invoices.addItem(identity.accountId, id, input);
    return reply.status(201).send({ data: item });
  });

  app.put('/v1/invoices/:id/items/:itemId', async (request) => {
    const identity = readIdentity(request, database);
    const { id, itemId } = invoiceItemParamsSchema.parse(request.params);
    const input = updateInvoiceItemInputSchema.parse(request.body);
    const item = invoices.updateItem(identity.accountId, id, itemId, input);
    return { data: item };
  });

  app.delete('/v1/invoices/:id/items/:itemId', async (request) => {
    const identity = readIdentity(request, database);
    const { id, itemId } = invoiceItemParamsSchema.parse(request.params);
    invoices.deleteItem(identity.accountId, id, itemId);
    return { status: 'deleted', id: itemId };
  });

  app.post('/v1/invoices/:id/confirm', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    const result = invoices.confirmInvoice(identity.accountId, id);
    return { data: result };
  });

  app.delete('/v1/invoices/:id', async (request) => {
    const identity = readIdentity(request, database);
    const { id } = idParamSchema.parse(request.params);
    invoices.archiveInvoice(identity.accountId, id);
    return { status: 'archived', id };
  });

  // Currency Rates
  app.get('/v1/currency-rates', async (request) => {
    const identity = readIdentity(request, database);
    const query = currencyRateQuerySchema.parse(request.query);
    const date = query.date ?? new Date().toISOString().slice(0, 10);

    const stored = currencyRates.getRate(identity.accountId, query.from, query.to, date);
    if (stored) {
      return { data: stored };
    }

    const fallback = getFallbackRate(query.from, query.to);
    return {
      data: {
        rateDate: date,
        baseCurrency: query.from,
        quoteCurrency: query.to,
        rate: fallback.rate,
        source: fallback.source,
        retrievedAt: new Date().toISOString()
      }
    };
  });

  app.post('/v1/currency-rates', async (request, reply) => {
    const identity = readIdentity(request, database);
    const input = setManualRateSchema.parse(request.body);
    const saved = currencyRates.saveRate(identity.accountId, {
      rateDate: input.date,
      baseCurrency: input.from,
      quoteCurrency: input.to,
      rate: input.rate,
      source: 'manual'
    });
    return reply.status(201).send({ data: saved });
  });

  return app;
}
