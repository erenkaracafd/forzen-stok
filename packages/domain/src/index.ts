import type {
  ConfirmInvoiceResult,
  CreateInvoiceItemInput,
  CreateManualPurchase,
  CreateProduct,
  CreateSupplier,
  CreateSupplierProduct,
  Currency,
  CurrencyRateRecord,
  CurrencyRateSource,
  Invoice,
  InvoiceItemReview,
  InvoiceStatus,
  InvoiceWithItems,
  Product,
  PurchaseRecord,
  PurchaseRecordWithComparison,
  Supplier,
  SupplierProduct,
  UpdateInvoiceItemInput,
  UpdateInvoiceMetadata,
  UpdateProduct,
  UpdateSupplier
} from '@peder/contracts';

export * from './decimal.js';
export * from './currency.js';

export const DEV_ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';
export const DEV_USER_ID = '00000000-0000-4000-8000-000000000002';

export interface RequestIdentity {
  accountId: string;
  userId: string;
}

export interface SupplierRepository {
  create(accountId: string, input: CreateSupplier): Supplier;
  search(accountId: string, query: string, limit: number): Supplier[];
  getById(accountId: string, id: string, includeArchived?: boolean): Supplier | null;
  update(accountId: string, id: string, input: UpdateSupplier): Supplier;
  archive(accountId: string, id: string): void;
}

export interface ProductRepository {
  create(accountId: string, input: CreateProduct): Product;
  search(accountId: string, query: string, limit: number): Product[];
  getById(accountId: string, id: string, includeArchived?: boolean): Product | null;
  update(accountId: string, id: string, input: UpdateProduct): Product;
  archive(accountId: string, id: string): void;
}

export interface SupplierProductRepository {
  create(accountId: string, input: CreateSupplierProduct): SupplierProduct;
  findBySupplier(accountId: string, supplierId: string): SupplierProduct[];
  findByProduct(accountId: string, productId: string): SupplierProduct[];
  getById(accountId: string, id: string): SupplierProduct | null;
  delete(accountId: string, id: string): void;
  updateCanonicalProduct(accountId: string, id: string, canonicalProductId: string | null): SupplierProduct;
}

export interface CurrencyRateRepository {
  getRate(accountId: string, from: Currency, to: Currency, date: string): CurrencyRateRecord | null;
  saveRate(accountId: string, record: {
    rateDate: string;
    baseCurrency: Currency;
    quoteCurrency: Currency;
    rate: string;
    source: CurrencyRateSource;
  }): CurrencyRateRecord;
}

export interface PurchaseRepository {
  recordPurchase(
    accountId: string,
    input: CreateManualPurchase,
    exchangeRate: string
  ): PurchaseRecord;
  getPurchasesByProduct(accountId: string, productId: string, limit?: number): PurchaseRecordWithComparison[];
  getPurchasesBySupplier(accountId: string, supplierId: string, limit?: number): PurchaseRecord[];
  getLatestPurchaseForProduct(accountId: string, productId: string): PurchaseRecord | null;
  getPurchaseById(accountId: string, id: string): PurchaseRecord | null;
  listRecentPurchases(accountId: string, limit?: number): PurchaseRecord[];
}

export interface UploadInvoiceData {
  supplierId?: string | null | undefined;
  invoiceNumber?: string | null | undefined;
  invoiceDate?: string | null | undefined;
  currency?: Currency | null | undefined;
  parserType?: string | null | undefined;
  parserVersion?: string | null | undefined;
  confidence?: number | null | undefined;
  warnings?: string[] | undefined;
  pdfReference: string;
  pdfHash: string;
  initialItems?: Array<{
    rawProductName?: string | null | undefined;
    rawProductCode?: string | null | undefined;
    quantity?: string | null | undefined;
    unit?: string | null | undefined;
    unitPrice?: string | null | undefined;
    currency?: Currency | null | undefined;
    canonicalProductId?: string | null | undefined;
    supplierProductId?: string | null | undefined;
    confidence?: number | null | undefined;
    warnings?: string[] | undefined;
  }> | undefined;
}

export interface InvoiceRepository {
  uploadInvoice(accountId: string, input: UploadInvoiceData): Invoice;
  getInvoiceById(accountId: string, id: string): InvoiceWithItems | null;
  listInvoices(accountId: string, status?: InvoiceStatus): Invoice[];
  updateMetadata(accountId: string, id: string, input: UpdateInvoiceMetadata): Invoice;
  updateItem(accountId: string, invoiceId: string, itemId: string, input: UpdateInvoiceItemInput): InvoiceItemReview;
  addItem(accountId: string, invoiceId: string, input: CreateInvoiceItemInput): InvoiceItemReview;
  deleteItem(accountId: string, invoiceId: string, itemId: string): void;
  replaceDraftItems(accountId: string, invoiceId: string, items: CreateInvoiceItemInput[]): InvoiceWithItems;
  confirmInvoice(accountId: string, id: string): ConfirmInvoiceResult;
  archiveInvoice(accountId: string, id: string): void;
}

export type SyncEntity = 'supplier' | 'product' | 'manual_purchase' | 'invoice';
export type SyncOperationKind = 'create' | 'update' | 'archive';

export interface PendingSyncOperation {
  id: string;
  accountId: string;
  clientId: string;
  entity: SyncEntity;
  entityId: string;
  operation: SyncOperationKind;
  payload: unknown;
  createdAt: string;
  attemptCount: number;
}

export interface SyncPushResult {
  operationId: string;
  status: 'applied' | 'already_applied' | 'rejected';
  serverVersion?: number;
  message?: string;
}

export interface SyncPort {
  push(identity: RequestIdentity, operations: PendingSyncOperation[]): Promise<SyncPushResult[]>;
  pull(identity: RequestIdentity, cursor?: string): Promise<{ cursor: string; changes: unknown[] }>;
}
