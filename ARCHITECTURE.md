# Architecture

This document describes the implementation present at the end of **Phase 4**.

## System shape

The repository is a TypeScript monorepo with two applications and four shared packages.

```text
Expo mobile app
  ├─ shared Zod contracts (including invoice review, parser, & confirmation schemas)
  ├─ Expo SQLite local_entities & local_purchases cache
  └─ sync_outbox + sync cursor schema
             │ HTTP/JSON
Fastify API  ├─ request identity boundary
             ├─ @peder/parser (unpdf text extraction, GİB E-Arşiv & generic table parser engine)
             ├─ account-scoped domain repositories (Product, Supplier, Purchase, Invoice)
             ├─ transaction-safe purchase & invoice confirmation services
             └─ SQLite database + ordered SQL migrations (0001, 0002, 0003)
```

`apps/mobile` owns UI and device persistence. `apps/api` owns HTTP concerns and application composition. `packages/contracts` is the schema boundary shared by both. `packages/domain` contains decimal arithmetic, currency provider, repository, and synchronization ports without framework code. `packages/parser` contains pure-JS PDF text and layout extraction, normalizers, and modular invoice parser strategies. `packages/database` is the current persistence adapter.

## Key decisions

### Expo and React Native
Expo provides a mobile-first iOS/Android client, document picker and filesystem capabilities, and Expo SQLite for the offline cache. Phase 3 introduces the "Faturalar" section, invoice list with review/confirmed status badges, 1-click test invoice upload modal, and an interactive invoice review screen with editable line items, line item additions/deletions, completeness validation, and one-tap confirmation.

### Fastify modular backend
Fastify supplies a compact typed API, structured logging, predictable lifecycle hooks, and modular plugins. In Phase 3, invoice endpoints are added:
- `POST /v1/invoices/upload`: Accepts base64 PDF payloads, calculates SHA-256 hash, enforces deduplication (returning HTTP 409 Conflict if already uploaded), saves file to disk, and seeds review items.
- `GET /v1/invoices`: Lists account invoices, optionally filtered by status (`needs_review` or `confirmed`).
- `GET /v1/invoices/:id`: Fetches invoice detail with all line items and review completeness status.
- `PATCH /v1/invoices/:id`: Updates invoice metadata (supplier, number, date, currency).
- `POST /v1/invoices/:id/items`: Adds a manual line item to a draft invoice.
- `PATCH /v1/invoices/:id/items/:itemId`: Edits raw item data (name, code, quantity, unit price, currency).
- `DELETE /v1/invoices/:id/items/:itemId`: Removes an unwanted or misread line item.
- `POST /v1/invoices/:id/confirm`: Transactional confirmation trust boundary.
- `DELETE /v1/invoices/:id`: Soft-archives an invoice.

### Invoice review and confirmation trust boundary
Invoices enter the system in `needs_review` status. Raw line item fields may be null or partially extracted:
1. Review fields are editable by the user directly in the mobile app.
2. The item completeness indicator dynamically checks if name, positive quantity, non-negative unit price, and currency are present.
3. Upon confirmation (`POST /v1/invoices/:id/confirm`):
   - Strict validation is executed against `confirmableInvoiceItemSchema`. Incomplete line items block confirmation with explicit validation errors.
   - In a single database transaction:
     - For each confirmed line item, a matching canonical product is resolved or auto-created, and supplier-product mappings are persisted.
     - Inbound stock movements are atomically created (`stock_movements` with `movement_type = 'purchase'`, `invoice_item_id = item.id`).
     - The invoice status transitions from `needs_review` to `confirmed`.
   - Confirmed invoice line items immediately appear in product purchase history and historical price comparisons alongside manual purchases.

### PDF extraction and parsing engine (@peder/parser)
Phase 4 introduces automated parsing of uploaded invoice PDFs:
1. **Extraction engine (`unpdf`)**: Pure TypeScript/JavaScript PDF text and layout extraction that runs identically in Node.js and browser/edge environments without native compilation dependencies.
2. **Normalizers**:
   - `parseTurkishNumber`: Robustly converts Turkish number formats (e.g. `1.800,00` or `1800,00` -> `"1800.00"`), rejecting alphanumeric codes (e.g. `5W-30`).
   - `parseTurkishDate`: Normalizes dates in `DD/MM/YYYY`, `DD.MM.YYYY`, and Turkish month text representations into `YYYY-MM-DD`.
   - `detectCurrency`: Recognizes TL, TRY, €, EUR, $, and USD.
3. **Parser strategies**:
   - `GibEArsivParser`: Specialized for Turkish Revenue Administration (GİB) E-Arşiv and E-Fatura standards. Extracts 16-character alphanumeric invoice codes (e.g., `GIB2026000001234`), VKN/TCKN (10 or 11 digits), invoice date, ETTN UUID, currency, and line items. Employs unit-anchored table row parsing around unit tokens (`Adet`, `Kg`, `Lt`, etc.) to reliably isolate product descriptions, quantities, and prices. Calculates mathematical consistency between quantity, price, and line totals.
   - `GenericTableParser`: Heuristic fallback parser for non-standard tabular invoices.
   - `InvoiceParserEngine`: Orchestrates strategy selection (`canParse`), automatic fallback, and options to force specific parsers.
4. **Automatic supplier matching & product mapping**:
   - Suppliers are matched by extracted tax number (VKN/TCKN) or normalized trade name.
   - Line items are automatically matched to canonical products using previously saved `supplier_products` mappings.
5. **Confidence scores & warning indicators**:
   - Item-level and invoice-level confidence scores ($0.0 - 1.0$) and warning arrays are generated, persisted in `invoices` and `invoice_items`, and highlighted in the mobile review screen.
6. **Reparse endpoint**:
   - `POST /v1/invoices/:id/reparse` re-runs the parser engine against stored draft PDF files, allowing users to refresh extracted items if parser rules are updated.

### Exact decimal arithmetic and rounding policy
Money, quantities, and exchange rates are stored as decimal strings rather than floating point values. All financial calculations are executed using BigInt-scaled integer arithmetic (`packages/domain/src/decimal.ts`), eliminating IEEE-754 binary floating-point drift. Calculations use half-up rounding:
- Unit prices: up to 4 decimal places.
- Monetary totals: 2 decimal places.
- Quantities: up to 4 decimal places.
- Exchange rates: 4 decimal places.

### Replaceable currency rate provider
Exchange rates are handled via `CurrencyRateProvider` with:
1. Exact 1.0000 rate for `from === to`.
2. Database lookup in `currency_rates` table.
3. Manual exchange rate overrides per purchase or per date.
4. Offline fallback exchange rate table for continuous operation without network connectivity.
5. Explicit source tagging (`'tcmb' | 'manual' | 'fixed' | 'fallback' | 'cached'`).

### Transaction-safe manual purchases & inbound stock movements
When a purchase is created:
1. Supplier and product validity are confirmed against the requesting account.
2. In a single immediate SQLite transaction:
   - The purchase is inserted into `manual_purchases` with exact unit prices, converted TRY prices, and totals.
   - An inbound `stock_movements` record (`movement_type = 'purchase'`) is created and linked via `manual_purchase_id`.
   - Any failure causes an immediate rollback, preventing orphan stock or purchase entries.

### Historical price comparisons & warnings
When purchase history is retrieved for a product, each purchase (from either manual purchases or confirmed invoices) is compared against its preceding purchase:
- **Same-currency comparison**: Percentage change in the original transaction currency.
- **Historical TRY comparison**: Percentage change in TRY equivalent, reflecting exchange rate shifts.
- **Warning thresholds**: Increases $\ge 10\%$ trigger visual warning tags and localized warnings for buyer protection.

## Domain schema

Every business table is either directly scoped by `account_id` or belongs to an account-owned parent. Repositories always include `account_id` in reads.

| Entity | Purpose and important constraints |
| --- | --- |
| `accounts`, `users` | Tenant boundary and authentication skeleton; users belong to one account. |
| `suppliers` | Supplier identity, tax number, parser selection, notes, archive/version metadata. |
| `canonical_products` | Internal product identity, primary code, aliases, archive/version metadata. |
| `supplier_products` | Maps a supplier's code/name to an optional canonical product. Unique per account, supplier, and code. |
| `manual_purchases` | Manual purchase entries with original currency, exchange rate, TRY conversion, and totals. |
| `invoices` | PDF reference/hash, supplier, status (`needs_review` / `confirmed`), parser metadata, confidence and warnings. |
| `invoice_items` | Extracted/review line items with `canonical_product_id`, unit prices, quantity, and warnings. |
| `currency_rates` | Dated base/quote rate with source and retrieval time. |
| `stock_movements` | Independent movement ledger. Linked to `manual_purchases` (via `manual_purchase_id`) and `invoice_items` (via `invoice_item_id`). |
| `sync_operations` | Server idempotency ledger keyed by account, client, and idempotency key. |

The database migrations are:
1. `packages/database/migrations/0001_initial.sql`
2. `packages/database/migrations/0002_manual_purchases.sql`
3. `packages/database/migrations/0003_invoice_item_canonical_product.sql`

## Available API

- `GET /health`
- `GET|POST /v1/suppliers`
- `GET|PUT|DELETE /v1/suppliers/:id`
- `GET /v1/suppliers/:id/purchases`
- `GET|POST /v1/suppliers/:id/products`
- `DELETE /v1/supplier-products/:id`
- `GET|POST /v1/products`
- `GET|PUT|DELETE /v1/products/:id`
- `GET /v1/products/:id/purchases`
- `GET|POST /v1/purchases`
- `GET|POST /v1/currency-rates`
- `POST /v1/invoices/upload`
- `GET /v1/invoices`
- `GET|PATCH|DELETE /v1/invoices/:id`
- `POST /v1/invoices/:id/items`
- `PATCH|DELETE /v1/invoices/:id/items/:itemId`
- `POST /v1/invoices/:id/confirm`
- `POST /v1/invoices/:id/reparse`
