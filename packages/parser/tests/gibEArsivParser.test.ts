import { describe, expect, it } from 'vitest';
import { GibEArsivParser } from '../src/gibEArsivParser.js';
import type { ExtractedPdfDocument } from '../src/types.js';

describe('GibEArsivParser', () => {
  const parser = new GibEArsivParser();

  const sampleEArsivText = `
    e-Arşiv Fatura
    BOSCH FREN SİSTEMLERİ SANAYİ VE TİCARET A.Ş.
    VKN: 1234567890
    Bursa OSB Mavi Cad. No: 12 Nilüfer / BURSA

    SAYIN: ÖRNEK OTO TAMİR SERVİSİ
    VKN: 9876543210

    Fatura No: GIB2024000001234
    Fatura Tarihi: 14/09/2024
    ETTN: c3c861ea-f17e-4a69-8266-70e60fa7706d

    Sıra No | Mal Hizmet | Miktar | Birim | Birim Fiyat | Tutar
    1 FB-900 Fren Balatası Takımı 4 Adet 450,00 1.800,00
    2 HF-22 Hava Filtresi 10 Adet 120,00 1.200,00

    Mal Hizmet Toplam Tutarı: 3.000,00 TL
    Toplam KDV: 600,00 TL
    Ödenecek Tutar: 3.600,00 TL
  `;

  const sampleDoc: ExtractedPdfDocument = {
    totalPages: 1,
    text: sampleEArsivText,
    pages: [sampleEArsivText],
    items: []
  };

  it('identifies GIB E-Arşiv invoice', () => {
    expect(parser.canParse(sampleDoc)).toBe(true);
  });

  it('extracts metadata and line items with high confidence', async () => {
    const result = await parser.parse(sampleDoc);

    expect(result.metadata.invoiceNumber).toBe('GIB2024000001234');
    expect(result.metadata.invoiceDate).toBe('2024-09-14');
    expect(result.metadata.supplierTaxNumber).toBe('1234567890');
    expect(result.metadata.supplierName).toContain('BOSCH FREN SİSTEMLERİ');
    expect(result.metadata.currency).toBe('TRY');
    expect(result.metadata.totalAmount).toBe('3600.00');
    expect(result.metadata.totalVat).toBe('600.00');
    expect(result.metadata.confidence).toBeGreaterThanOrEqual(0.85);

    expect(result.items.length).toBe(2);

    const [item1, item2] = result.items;
    expect(item1?.rawProductCode).toBe('FB-900');
    expect(item1?.rawProductName).toBe('Fren Balatası Takımı');
    expect(item1?.quantity).toBe('4');
    expect(item1?.unit).toBe('adet');
    expect(item1?.unitPrice).toBe('450.00');
    expect(item1?.total).toBe('1800.00');
    expect(item1?.confidence).toBeGreaterThanOrEqual(0.9);

    expect(item2?.rawProductCode).toBe('HF-22');
    expect(item2?.rawProductName).toBe('Hava Filtresi');
    expect(item2?.quantity).toBe('10');
    expect(item2?.unit).toBe('adet');
    expect(item2?.unitPrice).toBe('120.00');
    expect(item2?.total).toBe('1200.00');
    expect(item2?.confidence).toBeGreaterThanOrEqual(0.9);
  });
});

