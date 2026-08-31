import {
  productSchema,
  supplierSchema,
  type CreateProduct,
  type CreateSupplier,
  type Product,
  type Supplier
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

