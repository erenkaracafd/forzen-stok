import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { AppDatabase } from '@peder/database';
import { DEV_ACCOUNT_ID, DEV_USER_ID } from '@peder/domain';
import { createApp } from '../src/app.js';

const headers = { 'x-account-id': DEV_ACCOUNT_ID, 'x-user-id': DEV_USER_ID };

describe('Phase 2 supplier, product, mapping, and purchase API', () => {
  let database: AppDatabase;
  let app: FastifyInstance;

  beforeEach(async () => {
    database = new AppDatabase();
    database.migrate();
    database.ensureAccount(DEV_ACCOUNT_ID, DEV_USER_ID);
    app = await createApp(database);
  });

  afterEach(async () => {
    await app.close();
    database.close();
  });

  it('creates and searches a supplier', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/suppliers', headers, payload: { name: 'Marmara Parca' } });
    expect(created.statusCode).toBe(201);

    const result = await app.inject({ method: 'GET', url: '/v1/suppliers?q=Marmara', headers });
    expect(result.statusCode).toBe(200);
    expect(result.json().data).toHaveLength(1);
  });

  it('updates and archives a supplier', async () => {
    const created = await app.inject({ method: 'POST', url: '/v1/suppliers', headers, payload: { name: 'Orijinal Tedarikci' } });
    const id = created.json().data.id;

    const updated = await app.inject({ method: 'PUT', url: `/v1/suppliers/${id}`, headers, payload: { name: 'Guncel Tedarikci', notes: 'Guvenilir' } });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().data.name).toBe('Guncel Tedarikci');

    const archived = await app.inject({ method: 'DELETE', url: `/v1/suppliers/${id}`, headers });
    expect(archived.statusCode).toBe(200);

    const searchAfter = await app.inject({ method: 'GET', url: `/v1/suppliers?q=Guncel`, headers });
    expect(searchAfter.json().data).toHaveLength(0);
  });

  it('creates, updates, and archives a product', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers,
      payload: { name: 'Buji Takimi', primaryCode: 'BT-01' }
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().data.id;

    const updated = await app.inject({
      method: 'PUT',
      url: `/v1/products/${id}`,
      headers,
      payload: { name: 'Iridyum Buji Takimi', aliases: ['Buji', 'Iridyum'] }
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().data.name).toBe('Iridyum Buji Takimi');

    const detail = await app.inject({ method: 'GET', url: `/v1/products/${id}`, headers });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().data.aliases).toEqual(['Buji', 'Iridyum']);

    const archived = await app.inject({ method: 'DELETE', url: `/v1/products/${id}`, headers });
    expect(archived.statusCode).toBe(200);
  });

  it('creates and retrieves supplier-product mappings', async () => {
    const sRes = await app.inject({ method: 'POST', url: '/v1/suppliers', headers, payload: { name: 'Bosch Bayi' } });
    const supplierId = sRes.json().data.id;

    const pRes = await app.inject({ method: 'POST', url: '/v1/products', headers, payload: { name: 'Silecek', primaryCode: 'SIL-1' } });
    const productId = pRes.json().data.id;

    const mapRes = await app.inject({
      method: 'POST',
      url: `/v1/suppliers/${supplierId}/products`,
      headers,
      payload: {
        canonicalProductId: productId,
        supplierProductCode: 'B-SIL-AERO',
        supplierProductName: 'Bosch Aerotwin Silecek'
      }
    });
    expect(mapRes.statusCode).toBe(201);

    const listRes = await app.inject({ method: 'GET', url: `/v1/suppliers/${supplierId}/products`, headers });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().data).toHaveLength(1);
    expect(listRes.json().data[0].supplierProductCode).toBe('B-SIL-AERO');
  });

  it('records manual purchases with price comparison and rate conversion', async () => {
    const sRes = await app.inject({ method: 'POST', url: '/v1/suppliers', headers, payload: { name: 'Yedek Parca A.S.' } });
    const supplierId = sRes.json().data.id;

    const pRes = await app.inject({ method: 'POST', url: '/v1/products', headers, payload: { name: 'Hava Filtresi', primaryCode: 'HF-10' } });
    const productId = pRes.json().data.id;

    // First purchase in EUR
    const p1 = await app.inject({
      method: 'POST',
      url: '/v1/purchases',
      headers,
      payload: {
        supplierId,
        productId,
        purchaseDate: '2026-09-10',
        quantity: '10',
        unit: 'adet',
        unitPrice: '10.00',
        currency: 'EUR',
        manualExchangeRate: '40.0000'
      }
    });
    expect(p1.statusCode).toBe(201);
    expect(p1.json().data.totalPrice).toBe('100.00');
    expect(p1.json().data.unitPriceTry).toBe('400.0000');

    // Second purchase in EUR with price increase (+20%)
    const p2 = await app.inject({
      method: 'POST',
      url: '/v1/purchases',
      headers,
      payload: {
        supplierId,
        productId,
        purchaseDate: '2026-09-14',
        quantity: '5',
        unit: 'adet',
        unitPrice: '12.00',
        currency: 'EUR',
        manualExchangeRate: '41.0000'
      }
    });
    expect(p2.statusCode).toBe(201);

    // Fetch product purchase history
    const historyRes = await app.inject({
      method: 'GET',
      url: `/v1/products/${productId}/purchases`,
      headers
    });
    expect(historyRes.statusCode).toBe(200);
    const history = historyRes.json().data;
    expect(history).toHaveLength(2);
    expect(history[0].comparison).toBeDefined();
    expect(history[0].comparison.percentageChange).toBe('20.00');
    expect(history[0].comparison.direction).toBe('up');
    expect(history[0].comparison.warning).toBe(true);
  });

  it('manages currency rates via API', async () => {
    const saveRes = await app.inject({
      method: 'POST',
      url: '/v1/currency-rates',
      headers,
      payload: {
        from: 'USD',
        to: 'TRY',
        date: '2026-09-14',
        rate: '38.6500'
      }
    });
    expect(saveRes.statusCode).toBe(201);
    expect(saveRes.json().data.rate).toBe('38.6500');

    const getRes = await app.inject({
      method: 'GET',
      url: '/v1/currency-rates?from=USD&to=TRY&date=2026-09-14',
      headers
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().data.rate).toBe('38.6500');
  });

  it('uploads, reviews, deduplicates, and confirms invoices via API', async () => {
    const sRes = await app.inject({
      method: 'POST',
      url: '/v1/suppliers',
      headers,
      payload: { name: 'Fatura AS' }
    });
    const supplierId = sRes.json().data.id;

    const fakePdfBase64 = Buffer.from('%PDF-1.4 Mock Invoice Content').toString('base64');

    // 1. Upload invoice
    const upRes = await app.inject({
      method: 'POST',
      url: '/v1/invoices/upload',
      headers,
      payload: {
        supplierId,
        invoiceNumber: 'API-FAT-01',
        invoiceDate: '2026-09-14',
        currency: 'TRY',
        fileName: 'api_fat_01.pdf',
        fileBase64: fakePdfBase64,
        initialItems: [
          {
            rawProductName: 'Amortisor',
            rawProductCode: 'AM-50',
            quantity: '4',
            unit: 'adet',
            unitPrice: '800.00',
            currency: 'TRY'
          }
        ]
      }
    });
    expect(upRes.statusCode).toBe(201);
    const invoiceId = upRes.json().data.id;
    expect(upRes.json().data.status).toBe('needs_review');

    // 2. Reject duplicate hash upload
    const dupRes = await app.inject({
      method: 'POST',
      url: '/v1/invoices/upload',
      headers,
      payload: {
        supplierId,
        fileName: 'another_name.pdf',
        fileBase64: fakePdfBase64
      }
    });
    expect(dupRes.statusCode).toBe(409);

    // 3. Fetch invoice details with items
    const getInvRes = await app.inject({
      method: 'GET',
      url: `/v1/invoices/${invoiceId}`,
      headers
    });
    expect(getInvRes.statusCode).toBe(200);
    expect(getInvRes.json().data.items).toHaveLength(1);
    const itemId = getInvRes.json().data.items[0].id;

    // 4. Update item in review
    const updateItemRes = await app.inject({
      method: 'PUT',
      url: `/v1/invoices/${invoiceId}/items/${itemId}`,
      headers,
      payload: {
        unitPrice: '850.00'
      }
    });
    expect(updateItemRes.statusCode).toBe(200);
    expect(updateItemRes.json().data.unitPrice).toBe('850.00');

    // 5. Confirm invoice
    const confirmRes = await app.inject({
      method: 'POST',
      url: `/v1/invoices/${invoiceId}/confirm`,
      headers
    });
    expect(confirmRes.statusCode).toBe(200);
    expect(confirmRes.json().data.status).toBe('confirmed');
    expect(confirmRes.json().data.confirmedItemsCount).toBe(1);

    // 6. Verify invoice status is confirmed
    const getConfirmed = await app.inject({
      method: 'GET',
      url: `/v1/invoices/${invoiceId}`,
      headers
    });
    expect(getConfirmed.json().data.status).toBe('confirmed');

    // 7. Verify items appear in purchase history
    const suppPurchases = await app.inject({
      method: 'GET',
      url: `/v1/suppliers/${supplierId}/purchases`,
      headers
    });
    expect(suppPurchases.json().data.some((p: { productName: string }) => p.productName === 'Amortisor')).toBe(true);
  });

  it('automatically parses PDF invoices, extracts items, computes confidence, and supports reparse', async () => {
    // 1. Create a supplier with matching VKN
    const suppRes = await app.inject({
      method: 'POST',
      url: '/v1/suppliers',
      headers,
      payload: {
        name: 'Castrol Madeni Yağlar Sanayi A.Ş.',
        taxNumber: '7777777777'
      }
    });
    expect(suppRes.statusCode).toBe(201);
    const supplierId = suppRes.json().data.id;

    // 2. Prepare sample invoice text
    const sampleText = `
      e-Arşiv Fatura
      CASTROL MADENİ YAĞLAR SANAYİ A.Ş.
      VKN: 7777777777
      Fatura No: GIB2024000009999
      Fatura Tarihi: 12/09/2024
      ETTN: 11111111-2222-3333-4444-555555555555

      Sıra No Mal Hizmet Miktar Birim Birim Fiyat Tutar
      1 ENG-530 Motor Yağı Edge 5W-30 6 Adet 350,00 2.100,00
      2 TRN-759 Şanzıman Yağı 75W-90 2 Adet 200,00 400,00

      Mal Hizmet Toplam Tutarı: 2.500,00 TL
      Toplam KDV: 500,00 TL
      Ödenecek Tutar: 3.000,00 TL
    `;
    const pdfBase64 = Buffer.from(sampleText).toString('base64');

    // 3. Upload without initialItems or supplierId
    const upRes = await app.inject({
      method: 'POST',
      url: '/v1/invoices/upload',
      headers,
      payload: {
        fileName: 'castrol_auto_parse.pdf',
        fileBase64: pdfBase64
      }
    });
    expect(upRes.statusCode).toBe(201);
    const invoice = upRes.json().data;

    // Verify metadata auto-extracted
    expect(invoice.status).toBe('needs_review');
    expect(invoice.invoiceNumber).toBe('GIB2024000009999');
    expect(invoice.invoiceDate).toBe('2024-09-12');
    expect(invoice.supplierId).toBe(supplierId);
    expect(invoice.parserType).toBe('gib_earsv_v1');
    expect(invoice.confidence).toBeGreaterThanOrEqual(0.85);

    // Verify items auto-extracted
    const getRes = await app.inject({
      method: 'GET',
      url: `/v1/invoices/${invoice.id}`,
      headers
    });
    expect(getRes.statusCode).toBe(200);
    const items = getRes.json().data.items;
    expect(items.length).toBe(2);
    expect(items[0].rawProductCode).toBe('ENG-530');
    expect(items[0].rawProductName).toContain('Motor Yağı Edge');
    expect(items[0].quantity).toBe('6');
    expect(items[0].unitPrice).toBe('350.00');

    // 4. Test reparse endpoint
    const reparseRes = await app.inject({
      method: 'POST',
      url: `/v1/invoices/${invoice.id}/reparse`,
      headers,
      payload: {
        parserType: 'gib_earsv_v1'
      }
    });
    expect(reparseRes.statusCode).toBe(200);
    expect(reparseRes.json().data.items.length).toBe(2);
  });

  it('rejects an unknown account/user identity', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/products',
      headers: { ...headers, 'x-user-id': '99999999-9999-4999-8999-999999999999' }
    });
    expect(response.statusCode).toBe(401);
  });
});
