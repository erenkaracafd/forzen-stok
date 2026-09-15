import { describe, expect, it } from 'vitest';
import { InvoiceParserEngine } from '../src/engine.js';
import type { ExtractedPdfDocument } from '../src/types.js';

describe('InvoiceParserEngine', () => {
  const engine = new InvoiceParserEngine();

  it('selects GibEArsivParser when GİB keywords are present', async () => {
    const doc: ExtractedPdfDocument = {
      totalPages: 1,
      text: `
        e-Arşiv Fatura
        GIB2024000005555
        Tarih: 10/08/2024
        1 YAG-5W30 Motor Yağı 5W30 4 Adet 250,00 1.000,00
      `,
      pages: [],
      items: []
    };

    const result = await engine.parseDocument(doc);
    expect(result.metadata.parserType).toBe('gib_earsv_v1');
    expect(result.metadata.invoiceNumber).toBe('GIB2024000005555');
    expect(result.items.length).toBe(1);
    expect(result.items[0]?.rawProductName).toContain('Motor Yağı');
  });

  it('falls back to GenericTableParser when document is non-GİB table', async () => {
    const doc: ExtractedPdfDocument = {
      totalPages: 1,
      text: `
        COMMERCIAL INVOICE
        Invoice No: INV-998822
        Date: 2024-05-12
        Total: 500.00 USD
        Brake Disc Set 2 250.00
      `,
      pages: [],
      items: []
    };

    const result = await engine.parseDocument(doc);
    expect(result.metadata.parserType).toBe('generic_table_v1');
    expect(result.metadata.invoiceNumber).toBe('INV-998822');
    expect(result.metadata.currency).toBe('USD');
    expect(result.items.length).toBe(1);
    expect(result.items[0]?.rawProductName).toBe('Brake Disc Set');
    expect(result.items[0]?.unitPrice).toBe('250.00');
  });

  it('respects forcedParserType option', async () => {
    const doc: ExtractedPdfDocument = {
      totalPages: 1,
      text: `
        Fatura No: F-100
        Ürün 1 100
      `,
      pages: [],
      items: []
    };

    const result = await engine.parseDocument(doc, { forcedParserType: 'generic_table_v1' });
    expect(result.metadata.parserType).toBe('generic_table_v1');
  });
});

