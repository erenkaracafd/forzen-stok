import { z } from 'zod';

export const uuidSchema = z.uuid();
export const isoDateSchema = z.iso.date();
export const currencySchema = z.enum(['TRY', 'EUR', 'USD']);
export const invoiceStatusSchema = z.enum([
  'local_pending',
  'uploading',
  'processing',
  'needs_review',
  'confirmed',
  'sync_failed',
  'archived'
]);

export const decimalStringSchema = z.string().trim().regex(
  /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/,
  'Expected a base-10 decimal string.'
);

const invoiceItemSharedSchema = z.object({
  id: uuidSchema,
  invoiceId: uuidSchema,
  supplierProductId: uuidSchema.nullable().optional(),
  canonicalProductId: uuidSchema.nullable().optional(),
  rawProductCode: z.string().trim().min(1).nullable(),
  unit: z.string().trim().min(1).nullable(),
  grossUnitPrice: decimalStringSchema.nullable().optional(),
  discount: z.unknown().nullable().optional(),
  vat: z.unknown().nullable().optional(),
  netUnitCost: decimalStringSchema.nullable().optional(),
  exchangeRate: decimalStringSchema.nullable().optional(),
  unitCostTry: decimalStringSchema.nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  warnings: z.array(z.string()).default([])
});

/** Parser/review data may be incomplete and must never contain invented placeholders. */
export const invoiceItemReviewSchema = invoiceItemSharedSchema.extend({
  rawProductName: z.string().trim().min(1).nullable(),
  quantity: decimalStringSchema.nullable(),
  unitPrice: decimalStringSchema.nullable(),
  currency: currencySchema.nullable()
});

/** Required shape at the confirmation boundary before data becomes business history. */
export const confirmableInvoiceItemSchema = invoiceItemSharedSchema.extend({
  rawProductName: z.string().trim().min(1),
  quantity: decimalStringSchema.refine((value) => Number(value) > 0, 'Quantity must be positive.'),
  unitPrice: decimalStringSchema.refine((value) => Number(value) >= 0, 'Unit price cannot be negative.'),
  currency: currencySchema
});

export const invoiceSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  supplierId: uuidSchema.nullable(),
  supplierName: z.string().nullable().optional(),
  invoiceNumber: z.string().nullable(),
  invoiceDate: z.string().nullable(),
  pdfReference: z.string().nullable(),
  pdfHash: z.string().nullable(),
  currency: currencySchema.nullable(),
  parserType: z.string().nullable().optional(),
  parserVersion: z.string().nullable().optional(),
  status: invoiceStatusSchema,
  confidence: z.number().nullable().optional(),
  warnings: z.array(z.string()).default([]),
  archivedAt: z.string().nullable().optional(),
  version: z.number().int().default(1),
  itemsCount: z.number().int().default(0),
  totalAmount: decimalStringSchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const invoiceWithItemsSchema = invoiceSchema.extend({
  items: z.array(invoiceItemReviewSchema)
});

export const uploadInvoicePayloadSchema = z.object({
  supplierId: uuidSchema.nullable().optional(),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  invoiceDate: isoDateSchema.nullable().optional(),
  currency: currencySchema.nullable().optional(),
  parserType: z.string().trim().max(100).nullable().optional(),
  fileName: z.string().trim().min(1).max(255).default('fatura.pdf'),
  fileBase64: z.string().min(1, 'Fatura dosyası boş olamaz.'),
  initialItems: z.array(z.object({
    rawProductName: z.string().trim().nullable().optional(),
    rawProductCode: z.string().trim().nullable().optional(),
    quantity: decimalStringSchema.nullable().optional(),
    unit: z.string().trim().nullable().optional(),
    unitPrice: decimalStringSchema.nullable().optional(),
    currency: currencySchema.nullable().optional(),
    canonicalProductId: uuidSchema.nullable().optional(),
    supplierProductId: uuidSchema.nullable().optional(),
    confidence: z.number().nullable().optional(),
    warnings: z.array(z.string()).optional()
  })).optional()
});

export const reparseInvoicePayloadSchema = z.object({
  parserType: z.string().trim().max(100).nullable().optional()
});
export type ReparseInvoicePayload = z.infer<typeof reparseInvoicePayloadSchema>;

export const updateInvoiceMetadataSchema = z.object({
  supplierId: uuidSchema.nullable().optional(),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  invoiceDate: isoDateSchema.nullable().optional(),
  currency: currencySchema.nullable().optional()
});

export const updateInvoiceItemInputSchema = z.object({
  rawProductName: z.string().trim().nullable().optional(),
  rawProductCode: z.string().trim().nullable().optional(),
  quantity: decimalStringSchema.nullable().optional(),
  unit: z.string().trim().nullable().optional(),
  unitPrice: decimalStringSchema.nullable().optional(),
  currency: currencySchema.nullable().optional(),
  canonicalProductId: uuidSchema.nullable().optional(),
  supplierProductId: uuidSchema.nullable().optional()
});

export const createInvoiceItemInputSchema = z.object({
  id: uuidSchema.optional(),
  rawProductName: z.string().trim().nullable().optional(),
  rawProductCode: z.string().trim().nullable().optional(),
  quantity: decimalStringSchema.nullable().optional(),
  unit: z.string().trim().nullable().optional(),
  unitPrice: decimalStringSchema.nullable().optional(),
  currency: currencySchema.nullable().optional(),
  canonicalProductId: uuidSchema.nullable().optional(),
  supplierProductId: uuidSchema.nullable().optional(),
  confidence: z.number().nullable().optional(),
  warnings: z.array(z.string()).optional()
});

export const confirmInvoiceResultSchema = z.object({
  invoiceId: uuidSchema,
  status: z.literal('confirmed'),
  confirmedItemsCount: z.number().int(),
  stockMovementsCreated: z.number().int()
});

export const supplierSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  name: z.string().min(1).max(200),
  taxNumber: z.string().max(40).nullable(),
  parserType: z.string().max(100).nullable(),
  notes: z.string().max(2000).nullable(),
  archived: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const createSupplierSchema = supplierSchema.pick({
  id: true,
  name: true,
  taxNumber: true,
  parserType: true,
  notes: true
}).partial({ id: true, taxNumber: true, parserType: true, notes: true });

export const updateSupplierSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  taxNumber: z.string().max(40).nullable().optional(),
  parserType: z.string().max(100).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  archived: z.boolean().optional()
});

export const productSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  name: z.string().min(1).max(300),
  primaryCode: z.string().max(100).nullable(),
  aliases: z.array(z.string()),
  archived: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const createProductSchema = productSchema.pick({
  id: true,
  name: true,
  primaryCode: true,
  aliases: true
}).partial({ id: true, primaryCode: true, aliases: true });

export const updateProductSchema = z.object({
  name: z.string().min(1).max(300).optional(),
  primaryCode: z.string().max(100).nullable().optional(),
  aliases: z.array(z.string()).optional(),
  archived: z.boolean().optional()
});

export const supplierProductSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  supplierId: uuidSchema,
  canonicalProductId: uuidSchema.nullable(),
  supplierProductCode: z.string().min(1).max(100),
  supplierProductName: z.string().min(1).max(300),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const createSupplierProductSchema = z.object({
  id: uuidSchema.optional(),
  supplierId: uuidSchema,
  canonicalProductId: uuidSchema.nullable().optional(),
  supplierProductCode: z.string().trim().min(1).max(100),
  supplierProductName: z.string().trim().min(1).max(300)
});

export const updateSupplierProductSchema = z.object({
  canonicalProductId: uuidSchema.nullable(),
  supplierProductCode: z.string().trim().min(1).max(100).optional(),
  supplierProductName: z.string().trim().min(1).max(300).optional()
});

export const currencyRateSourceSchema = z.enum(['tcmb', 'manual', 'fixed', 'fallback', 'cached']);

export const currencyRateRecordSchema = z.object({
  id: uuidSchema.optional(),
  rateDate: z.string(),
  baseCurrency: currencySchema,
  quoteCurrency: currencySchema,
  rate: decimalStringSchema,
  source: currencyRateSourceSchema,
  retrievedAt: z.string()
});

export const currencyRateQuerySchema = z.object({
  from: currencySchema,
  to: currencySchema,
  date: isoDateSchema.optional()
});

export const setManualRateSchema = z.object({
  from: currencySchema,
  to: currencySchema,
  date: isoDateSchema,
  rate: decimalStringSchema.refine((v) => Number(v) > 0, 'Exchange rate must be positive.')
});

export const purchaseRecordSourceTypeSchema = z.enum(['manual', 'invoice']);

export const purchaseRecordSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  supplierId: uuidSchema,
  supplierName: z.string(),
  productId: uuidSchema,
  productName: z.string(),
  purchaseDate: z.string(),
  invoiceNumber: z.string().nullable(),
  quantity: decimalStringSchema,
  unit: z.string().nullable(),
  unitPrice: decimalStringSchema,
  currency: currencySchema,
  exchangeRate: decimalStringSchema,
  unitPriceTry: decimalStringSchema,
  totalPrice: decimalStringSchema,
  totalPriceTry: decimalStringSchema,
  notes: z.string().nullable(),
  sourceType: purchaseRecordSourceTypeSchema,
  sourceId: uuidSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const createManualPurchaseSchema = z.object({
  id: uuidSchema.optional(),
  supplierId: uuidSchema,
  productId: uuidSchema,
  purchaseDate: isoDateSchema,
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  quantity: decimalStringSchema.refine((value) => Number(value) > 0, 'Quantity must be positive.'),
  unit: z.string().trim().max(50).nullable().optional(),
  unitPrice: decimalStringSchema.refine((value) => Number(value) >= 0, 'Unit price cannot be negative.'),
  currency: currencySchema,
  manualExchangeRate: decimalStringSchema.refine((value) => Number(value) > 0, 'Exchange rate must be positive.').optional(),
  notes: z.string().max(2000).nullable().optional()
});

export const priceComparisonDirectionSchema = z.enum(['up', 'down', 'same']);

export const priceComparisonSchema = z.object({
  previousUnitPrice: decimalStringSchema,
  currentUnitPrice: decimalStringSchema,
  currency: currencySchema,
  priceChange: decimalStringSchema,
  percentageChange: decimalStringSchema,
  direction: priceComparisonDirectionSchema,
  previousUnitPriceTry: decimalStringSchema,
  currentUnitPriceTry: decimalStringSchema,
  tryPriceChange: decimalStringSchema,
  tryPercentageChange: decimalStringSchema,
  tryDirection: priceComparisonDirectionSchema,
  warning: z.boolean(),
  warningMessage: z.string().nullable()
});

export const purchaseRecordWithComparisonSchema = purchaseRecordSchema.extend({
  comparison: priceComparisonSchema.nullable().optional()
});

export const productDetailSchema = productSchema.extend({
  supplierMappings: z.array(supplierProductSchema),
  latestPurchase: purchaseRecordSchema.nullable().optional(),
  totalPurchasesCount: z.number().int().default(0)
});

export const supplierDetailSchema = supplierSchema.extend({
  mappedProducts: z.array(supplierProductSchema),
  totalPurchasesCount: z.number().int().default(0)
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(200).default(''),
  limit: z.coerce.number().int().min(1).max(100).default(30)
});

export const apiErrorSchema = z.object({
  error: z.string(),
  message: z.string(),
  details: z.unknown().optional()
});

export type Currency = z.infer<typeof currencySchema>;
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;
export type InvoiceItemReview = z.infer<typeof invoiceItemReviewSchema>;
export type ConfirmableInvoiceItem = z.infer<typeof confirmableInvoiceItemSchema>;
export type Invoice = z.infer<typeof invoiceSchema>;
export type InvoiceWithItems = z.infer<typeof invoiceWithItemsSchema>;
export type UploadInvoicePayload = z.infer<typeof uploadInvoicePayloadSchema>;
export type UpdateInvoiceMetadata = z.infer<typeof updateInvoiceMetadataSchema>;
export type UpdateInvoiceItemInput = z.infer<typeof updateInvoiceItemInputSchema>;
export type CreateInvoiceItemInput = z.infer<typeof createInvoiceItemInputSchema>;
export type ConfirmInvoiceResult = z.infer<typeof confirmInvoiceResultSchema>;
export type Supplier = z.infer<typeof supplierSchema>;
export type CreateSupplier = z.infer<typeof createSupplierSchema>;
export type UpdateSupplier = z.infer<typeof updateSupplierSchema>;
export type Product = z.infer<typeof productSchema>;
export type CreateProduct = z.infer<typeof createProductSchema>;
export type UpdateProduct = z.infer<typeof updateProductSchema>;
export type SupplierProduct = z.infer<typeof supplierProductSchema>;
export type CreateSupplierProduct = z.infer<typeof createSupplierProductSchema>;
export type UpdateSupplierProduct = z.infer<typeof updateSupplierProductSchema>;
export type CurrencyRateSource = z.infer<typeof currencyRateSourceSchema>;
export type CurrencyRateRecord = z.infer<typeof currencyRateRecordSchema>;
export type PurchaseRecord = z.infer<typeof purchaseRecordSchema>;
export type CreateManualPurchase = z.infer<typeof createManualPurchaseSchema>;
export type PriceComparison = z.infer<typeof priceComparisonSchema>;
export type PurchaseRecordWithComparison = z.infer<typeof purchaseRecordWithComparisonSchema>;
export type ProductDetail = z.infer<typeof productDetailSchema>;
export type SupplierDetail = z.infer<typeof supplierDetailSchema>;
