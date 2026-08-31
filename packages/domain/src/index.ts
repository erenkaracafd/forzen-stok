import type { CreateProduct, CreateSupplier, Product, Supplier } from '@peder/contracts';

export const DEV_ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';
export const DEV_USER_ID = '00000000-0000-4000-8000-000000000002';

export interface RequestIdentity {
  accountId: string;
  userId: string;
}

export interface SupplierRepository {
  create(accountId: string, input: CreateSupplier): Supplier;
  search(accountId: string, query: string, limit: number): Supplier[];
  getById(accountId: string, id: string): Supplier | null;
}

export interface ProductRepository {
  create(accountId: string, input: CreateProduct): Product;
  search(accountId: string, query: string, limit: number): Product[];
  getById(accountId: string, id: string): Product | null;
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
