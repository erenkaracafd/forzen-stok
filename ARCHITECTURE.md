# Architecture

This document describes the implementation present at the end of Phase 1. It intentionally does not describe Phase 2–6 features as if they already exist.

## System shape

The repository is a TypeScript monorepo with two applications and three shared packages.

```text
Expo mobile app
  ├─ shared Zod contracts
  ├─ Expo SQLite local_entities cache
  └─ sync_outbox + sync cursor schema
             │ HTTP/JSON
Fastify API  ├─ request identity boundary
             ├─ account-scoped domain repositories
             └─ SQLite database + ordered SQL migrations
```

`apps/mobile` owns UI and device persistence. `apps/api` owns HTTP concerns and application composition. `packages/contracts` is the schema boundary shared by both. `packages/domain` contains repository and synchronization ports without framework code. `packages/database` is the current persistence adapter.

## Key decisions

### Expo and React Native

Expo provides a mobile-first iOS/Android client, document picker and filesystem capabilities needed in Phase 3, and Expo SQLite for the offline cache. The current UI is a deliberately small product/supplier search-and-create shell.

### Fastify modular backend

Fastify supplies a compact typed API, structured logging, predictable lifecycle hooks, and enough modularity to add invoice processing without introducing microservices. Parsing and object storage will be separate backend modules in later phases.

### SQLite now, adapter boundary for PostgreSQL later

Phase 1 must run from a fresh checkout without requiring Docker or a cloud database. Node's built-in SQLite driver meets that goal. SQL migrations are explicit and transactional. Repository interfaces isolate persistence from the HTTP layer. A later PostgreSQL adapter can preserve the domain/API model.

Money, quantities, and exchange rates are stored as decimal strings rather than floating point values. UUIDs are text keys so clients can safely allocate IDs offline.

### Shared schema validation

Zod contracts validate API inputs and persistence outputs. `invoiceItemReviewSchema` represents untrusted extracted/review data and permits null for parser fields that were not found. `confirmableInvoiceItemSchema` is the strict trust-boundary shape and requires a product name, positive quantity, non-negative unit price, and supported currency. Parser output will use the normalized review schema in Phase 4 and must pass deterministic validation before confirmation.

### Extracted review data versus confirmed business data

`invoice_items` first stores faithful parser output for the editable review workflow. `raw_product_name`, `quantity`, `unit_price`, and `currency` are nullable because absence is meaningful parser output; the application must never replace missing values with `0`, an empty string, or a synthetic currency.

An invoice changing to `confirmed` is a trust boundary, not another parser state. The future confirmation service must validate every line with `confirmableInvoiceItemSchema` before performing the confirmation transaction. Database triggers provide defense in depth: they reject confirmation with no lines or incomplete required fields, and reject later writes that would make a confirmed line incomplete. Phase 3 will add the transactional service that creates and maintains derived purchase history.

## Domain schema

Every business table is either directly scoped by `account_id` or belongs to an account-owned parent. Current repositories always include `account_id` in reads.

| Entity | Purpose and important constraints |
| --- | --- |
| `accounts`, `users` | Tenant boundary and authentication skeleton; users belong to one account. |
| `suppliers` | Supplier identity, tax number, parser selection, notes, archive/version metadata. |
| `canonical_products` | Internal product identity, primary code, aliases, archive/version metadata. |
| `supplier_products` | Maps a supplier's code/name to an optional canonical product. Unique per account, supplier, and code. |
| `invoices` | PDF reference/hash, supplier, status, parser metadata, confidence and warnings. Hash and reliable invoice identities have duplicate constraints. |
| `invoice_items` | Faithful, possibly incomplete extracted/review fields plus discounts/VAT metadata, historical rate/TRY value, confidence and warnings. Confirmation guards require business fields before the parent invoice can be confirmed. |
| `currency_rates` | Dated base/quote rate with source and retrieval time. |
| `stock_movements` | Independent movement ledger. Purchase, sale, manual, and correction types are modeled without claiming stock accuracy. |
| `sync_operations` | Server idempotency ledger keyed by account, client, and idempotency key. |

The first migration is `packages/database/migrations/0001_initial.sql`. Important records use archive fields/statuses rather than cascade deletion.

## Identity and isolation

Phase 1 uses request headers as the authentication seam. The API validates both UUID format and that the user belongs to the supplied account. Local development seeds fixed UUIDs at startup. This is not sufficient for production; a verified-token adapter must supply `RequestIdentity` before deployment.

All repository methods require `accountId`, and isolation is covered by tests. Future services must not accept account ownership from business payloads; it comes from verified request identity.

## Offline and synchronization strategy

The mobile database already defines:

- an account-scoped `local_entities` read cache for products and suppliers,
- a durable `sync_outbox` for pending mutations and queued file metadata,
- `sync_metadata` for a server pull cursor.

The mobile search shell populates its local cache after successful reads and falls back to cached search when the API is unavailable.

Opening the device database and creating its schema are protected by one shared initialization gate. Every cache/search operation awaits that gate, concurrent callers share the same in-flight initialization, and a failed attempt can be retried. The UI remains in a short Turkish initialization state until the local schema is ready, so immediate interaction cannot race table creation.

The Phase 5 protocol will use this flow:

1. The client creates a UUID and commits its local entity plus outbox operation in one device transaction.
2. Push sends ordered operations with stable client and idempotency keys.
3. The server records/applies each key transactionally; retries return `already_applied` rather than duplicating data.
4. Pull uses an opaque cursor and server versions to retrieve account changes.
5. Conflicts are detected from entity versions. Confirmed financial data requires explicit resolution; safe metadata can use deterministic last-write rules.
6. PDF bytes use a content hash and resumable storage upload. The invoice record retains the same client UUID across retries.

Only the interfaces and local/server persistence foundations exist today. Retry execution, conflict UX, and multi-device pull are Phase 5 work.

## PDF processing boundary

No parser is implemented in Phase 1. The later backend module will select supplier-specific versioned parsers before a generic fallback. All implementations will return one normalized review contract and validation warnings. Missing values remain null and visible for correction. Results enter `needs_review`; permanent purchase history is created only after strict confirmation validation and an explicit confirmation transaction.

## Transaction and deletion policy

Migrations run inside immediate transactions. Phase 3 invoice confirmation/editing will use one database transaction for invoice items, derived purchase history, and stock movements. Important financial entities will be archived, not physically deleted by default.
