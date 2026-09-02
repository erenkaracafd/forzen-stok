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
  supplierProductId: uuidSchema.nullable(),
  rawProductCode: z.string().trim().min(1).nullable(),
  unit: z.string().trim().min(1).nullable(),
  grossUnitPrice: decimalStringSchema.nullable(),
  discount: z.unknown().nullable(),
  vat: z.unknown().nullable(),
  netUnitCost: decimalStringSchema.nullable(),
  exchangeRate: decimalStringSchema.nullable(),
  unitCostTry: decimalStringSchema.nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  warnings: z.array(z.string())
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

export const supplierSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  name: z.string().min(1).max(200),
  taxNumber: z.string().max(40).nullable(),
  parserType: z.string().max(100).nullable(),
  notes: z.string().max(2000).nullable(),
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
export type Supplier = z.infer<typeof supplierSchema>;
export type CreateSupplier = z.infer<typeof createSupplierSchema>;
export type Product = z.infer<typeof productSchema>;
export type CreateProduct = z.infer<typeof createProductSchema>;
