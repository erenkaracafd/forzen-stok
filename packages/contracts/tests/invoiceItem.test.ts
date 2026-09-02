import { describe, expect, it } from 'vitest';
import { confirmableInvoiceItemSchema, invoiceItemReviewSchema } from '../src/index.js';

const sharedFields = {
  id: '40000000-0000-4000-8000-000000000001',
  invoiceId: '40000000-0000-4000-8000-000000000002',
  supplierProductId: null,
  rawProductCode: null,
  unit: null,
  grossUnitPrice: null,
  discount: null,
  vat: null,
  netUnitCost: null,
  exchangeRate: null,
  unitCostTry: null,
  confidence: null,
  warnings: []
};

describe('invoice item trust boundary', () => {
  it('accepts genuinely missing parser fields in review data', () => {
    const result = invoiceItemReviewSchema.safeParse({
      ...sharedFields,
      rawProductName: null,
      quantity: null,
      unitPrice: null,
      currency: null
    });

    expect(result.success).toBe(true);
  });

  it('requires valid business fields for confirmation', () => {
    const valid = {
      ...sharedFields,
      rawProductName: 'Brake Pad',
      quantity: '2.5',
      unitPrice: '8.50',
      currency: 'EUR'
    };

    expect(confirmableInvoiceItemSchema.safeParse(valid).success).toBe(true);
    expect(confirmableInvoiceItemSchema.safeParse({ ...valid, quantity: '0' }).success).toBe(false);
    expect(confirmableInvoiceItemSchema.safeParse({ ...valid, quantity: 'two' }).success).toBe(false);
    expect(confirmableInvoiceItemSchema.safeParse({ ...valid, unitPrice: '-1' }).success).toBe(false);
    expect(confirmableInvoiceItemSchema.safeParse({ ...valid, currency: null }).success).toBe(false);
  });
});
