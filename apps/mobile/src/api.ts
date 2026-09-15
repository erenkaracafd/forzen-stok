import {
  confirmInvoiceResultSchema,
  currencyRateRecordSchema,
  invoiceItemReviewSchema,
  invoiceSchema,
  invoiceWithItemsSchema,
  productDetailSchema,
  productSchema,
  purchaseRecordSchema,
  purchaseRecordWithComparisonSchema,
  supplierDetailSchema,
  supplierProductSchema,
  supplierSchema,
  type ConfirmInvoiceResult,
  type CreateInvoiceItemInput,
  type CreateManualPurchase,
  type CreateProduct,
  type CreateSupplier,
  type Currency,
  type CurrencyRateRecord,
  type Invoice,
  type InvoiceItemReview,
  type InvoiceStatus,
  type InvoiceWithItems,
  type Product,
  type ProductDetail,
  type PurchaseRecord,
  type PurchaseRecordWithComparison,
  type Supplier,
  type SupplierDetail,
  type SupplierProduct,
  type UpdateInvoiceItemInput,
  type UpdateInvoiceMetadata,
  type UpdateProduct,
  type UpdateSupplier,
  type UploadInvoicePayload
} from '@peder/contracts';
import { z } from 'zod';
import { API_URL, DEV_ACCOUNT_ID, DEV_USER_ID } from './config';

const headers = {
  'content-type': 'application/json',
  'x-account-id': DEV_ACCOUNT_ID,
  'x-user-id': DEV_USER_ID
};

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...init?.headers } });
  const body = await response.json() as unknown;
  if (!response.ok) throw new Error(`API request failed (${response.status})`);
  return body;
}

export async function searchProducts(query: string): Promise<Product[]> {
  const body = await request(`/v1/products?q=${encodeURIComponent(query)}`);
  return z.object({ data: z.array(productSchema) }).parse(body).data;
}

export async function searchSuppliers(query: string): Promise<Supplier[]> {
  const body = await request(`/v1/suppliers?q=${encodeURIComponent(query)}`);
  return z.object({ data: z.array(supplierSchema) }).parse(body).data;
}

export async function createProduct(input: CreateProduct): Promise<Product> {
  const body = await request('/v1/products', { method: 'POST', body: JSON.stringify(input) });
  return z.object({ data: productSchema }).parse(body).data;
}

export async function createSupplier(input: CreateSupplier): Promise<Supplier> {
  const body = await request('/v1/suppliers', { method: 'POST', body: JSON.stringify(input) });
  return z.object({ data: supplierSchema }).parse(body).data;
}

export async function getProduct(id: string): Promise<ProductDetail> {
  const body = await request(`/v1/products/${id}`);
  return z.object({ data: productDetailSchema }).parse(body).data;
}

export async function updateProduct(id: string, input: UpdateProduct): Promise<Product> {
  const body = await request(`/v1/products/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return z.object({ data: productSchema }).parse(body).data;
}

export async function archiveProduct(id: string): Promise<void> {
  await request(`/v1/products/${id}`, { method: 'DELETE' });
}

export async function getProductPurchases(id: string): Promise<PurchaseRecordWithComparison[]> {
  const body = await request(`/v1/products/${id}/purchases`);
  return z.object({ data: z.array(purchaseRecordWithComparisonSchema) }).parse(body).data;
}

export async function getSupplier(id: string): Promise<SupplierDetail> {
  const body = await request(`/v1/suppliers/${id}`);
  return z.object({ data: supplierDetailSchema }).parse(body).data;
}

export async function updateSupplier(id: string, input: UpdateSupplier): Promise<Supplier> {
  const body = await request(`/v1/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return z.object({ data: supplierSchema }).parse(body).data;
}

export async function archiveSupplier(id: string): Promise<void> {
  await request(`/v1/suppliers/${id}`, { method: 'DELETE' });
}

export async function getSupplierPurchases(id: string): Promise<PurchaseRecord[]> {
  const body = await request(`/v1/suppliers/${id}/purchases`);
  return z.object({ data: z.array(purchaseRecordSchema) }).parse(body).data;
}

export async function getSupplierProducts(supplierId: string): Promise<SupplierProduct[]> {
  const body = await request(`/v1/suppliers/${supplierId}/products`);
  return z.object({ data: z.array(supplierProductSchema) }).parse(body).data;
}

export async function createSupplierProduct(supplierId: string, input: {
  canonicalProductId?: string | null;
  supplierProductCode: string;
  supplierProductName: string;
}): Promise<SupplierProduct> {
  const body = await request(`/v1/suppliers/${supplierId}/products`, { method: 'POST', body: JSON.stringify(input) });
  return z.object({ data: supplierProductSchema }).parse(body).data;
}

export async function deleteSupplierProduct(id: string): Promise<void> {
  await request(`/v1/supplier-products/${id}`, { method: 'DELETE' });
}

export async function createPurchase(input: CreateManualPurchase): Promise<PurchaseRecord> {
  const body = await request('/v1/purchases', { method: 'POST', body: JSON.stringify(input) });
  return z.object({ data: purchaseRecordSchema }).parse(body).data;
}

export async function getCurrencyRate(from: Currency, to: Currency, date?: string): Promise<CurrencyRateRecord> {
  const path = date
    ? `/v1/currency-rates?from=${from}&to=${to}&date=${date}`
    : `/v1/currency-rates?from=${from}&to=${to}`;
  const body = await request(path);
  return z.object({ data: currencyRateRecordSchema }).parse(body).data;
}

// Invoices (Phase 3)
export async function uploadInvoice(payload: UploadInvoicePayload): Promise<Invoice> {
  const body = await request('/v1/invoices/upload', { method: 'POST', body: JSON.stringify(payload) });
  return z.object({ data: invoiceSchema }).parse(body).data;
}

export async function getInvoices(status?: InvoiceStatus): Promise<Invoice[]> {
  const path = status ? `/v1/invoices?status=${status}` : '/v1/invoices';
  const body = await request(path);
  return z.object({ data: z.array(invoiceSchema) }).parse(body).data;
}

export async function getInvoice(id: string): Promise<InvoiceWithItems> {
  const body = await request(`/v1/invoices/${id}`);
  return z.object({ data: invoiceWithItemsSchema }).parse(body).data;
}

export async function updateInvoiceMetadata(id: string, payload: UpdateInvoiceMetadata): Promise<Invoice> {
  const body = await request(`/v1/invoices/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  return z.object({ data: invoiceSchema }).parse(body).data;
}

export async function updateInvoiceItem(invoiceId: string, itemId: string, payload: UpdateInvoiceItemInput): Promise<InvoiceItemReview> {
  const body = await request(`/v1/invoices/${invoiceId}/items/${itemId}`, { method: 'PUT', body: JSON.stringify(payload) });
  return z.object({ data: invoiceItemReviewSchema }).parse(body).data;
}

export async function addInvoiceItem(invoiceId: string, payload: CreateInvoiceItemInput): Promise<InvoiceItemReview> {
  const body = await request(`/v1/invoices/${invoiceId}/items`, { method: 'POST', body: JSON.stringify(payload) });
  return z.object({ data: invoiceItemReviewSchema }).parse(body).data;
}

export async function deleteInvoiceItem(invoiceId: string, itemId: string): Promise<void> {
  await request(`/v1/invoices/${invoiceId}/items/${itemId}`, { method: 'DELETE' });
}

export async function confirmInvoice(id: string): Promise<ConfirmInvoiceResult> {
  const body = await request(`/v1/invoices/${id}/confirm`, { method: 'POST' });
  return z.object({ data: confirmInvoiceResultSchema }).parse(body).data;
}

export async function reparseInvoice(id: string, parserType?: string): Promise<InvoiceWithItems> {
  const body = await request(`/v1/invoices/${id}/reparse`, {
    method: 'POST',
    body: JSON.stringify({ parserType })
  });
  return z.object({ data: invoiceWithItemsSchema }).parse(body).data;
}

export async function archiveInvoice(id: string): Promise<void> {
  await request(`/v1/invoices/${id}`, { method: 'DELETE' });
}
