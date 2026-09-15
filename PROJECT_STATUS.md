# Project Status

## Current phase

**Phase 4 — PDF Extraction & Parsing Engine: complete**

**Ready for Phase 5 — Multi-device Sync & Offline Outbox.**

## Completed

### Phase 1
- npm-workspaces monorepo with mobile, API, contracts, domain, and database boundaries
- Expo mobile shell with product/supplier sections, fast search, and basic create forms
- Expo SQLite local cache, cached offline search fallback, sync outbox, and cursor schema
- Fastify API health endpoint and account-scoped supplier/product create/search endpoints
- Shared Zod contracts and typed repository/synchronization interfaces
- Transactional initial migration for accounts, users, suppliers, canonical/supplier products, invoices/items, currency rates, stock movements, and sync operations
- UUID-based identity and development authentication seam
- Duplicate constraints for PDF hash and reliable supplier/invoice-number combinations
- Repository isolation, search, migration idempotency, and API tests
- Architecture and run documentation
- Nullable invoice extraction/review fields with strict confirmation contracts and database guards
- Turkish UI string layer with correct Turkish characters and `tr-TR` locale conventions
- Race-free, retryable mobile SQLite initialization gate with initialization UI
- GitHub Actions CI for pushes and pull requests to `main`
- Initialization concurrency/retry and invoice review/confirmation boundary tests

### Phase 2
- `PurchaseRecord` contracts, `createManualPurchaseSchema`, `priceComparisonSchema`, and `supplierProductSchema` in `@peder/contracts`
- Exact BigInt-scaled financial decimal arithmetic (`add`, `subtract`, `multiply`, `divide`, `round`, `compare`) in `@peder/domain` with half-up rounding policy
- Price comparison engine computing same-currency variance, historical TRY equivalent variance, direction (`up` / `down` / `same`), and warning threshold triggers (>10%)
- Replaceable `CurrencyRateProvider` interface with database caching, manual rate overrides, and offline fallback rates
- Database migration `0002_manual_purchases.sql` with foreign keys to accounts, suppliers, and canonical products, plus `manual_purchase_id` link in `stock_movements`
- Product and supplier update (`PUT`) and soft-archive (`DELETE`) operations
- Supplier-product code and name mapping repository and API endpoints (`POST|GET /v1/suppliers/:id/products`, `DELETE /v1/supplier-products/:id`)
- Transaction-safe manual purchase service generating inbound stock movements (`stock_movements` with `movement_type = 'purchase'`) atomically
- Rich mobile product and supplier detail views with purchase history, last purchase highlights, price change badges, supplier mapping lists, and edit/archive actions
- Manual purchase modal with currency toggling (TRY/EUR/USD), live exchange rate lookup, and real-time price increase warnings
- Offline caching for purchase history in Expo SQLite
- Comprehensive unit, repository, and API test suite (34 tests passing cleanly)

### Phase 3
- Shared invoice Zod contracts in `@peder/contracts`: `invoiceSchema`, `invoiceWithItemsSchema`, `uploadInvoicePayloadSchema`, `updateInvoiceMetadataSchema`, `updateInvoiceItemInputSchema`, `createInvoiceItemInputSchema`, `confirmInvoiceResultSchema`
- Typed `InvoiceRepository` and `UploadInvoiceData` domain ports in `@peder/domain`
- Database migration `0003_invoice_item_canonical_product.sql` adding `canonical_product_id` to `invoice_items`
- `SqliteInvoiceRepository` in `@peder/database` supporting invoice upload, SHA-256 deduplication, line item CRUD, and atomic confirmation creating inbound `stock_movements`
- Unified purchase history in `SqlitePurchaseRepository` seamlessly combining manual purchases and confirmed invoice line items
- Fastify API invoice endpoints with Node 24 SQLite unique constraint handling (HTTP 409 Conflict): `POST /v1/invoices/upload`, `GET /v1/invoices`, `GET /v1/invoices/:id`, `PATCH /v1/invoices/:id`, `POST /v1/invoices/:id/items`, `PATCH /v1/invoices/:id/items/:itemId`, `DELETE /v1/invoices/:id/items/:itemId`, `POST /v1/invoices/:id/confirm`, `DELETE /v1/invoices/:id`
- Mobile "Faturalar" section with list view, status filters, status badges ("İnceleme Bekliyor" / "Onaylandı"), and 1-click test invoice upload modal
- Interactive Invoice Review screen in `apps/mobile/App.tsx` allowing line item editing, addition, deletion, completeness badges, and transactional confirmation
- Visible app title updated cleanly to **"Stok Takip"**
- Zero-drift verification suite (`npm run check` with 36/36 tests passing, clean linting, typechecking, and builds)

### Phase 4
- Dedicated parser workspace package `@peder/parser` using pure JS/TS `unpdf` for zero native build dependencies
- Turkish number parser (handles dots/commas, rejects alphanumeric tokens like `5W-30`), Turkish date normalizer, and currency detector in `@peder/parser`
- Specialized GİB E-Arşiv / E-Fatura parser extracting 16-character invoice numbers, VKN/TCKN, dates, currencies, and line items via unit-anchored token extraction
- Generic fallback table parser for non-standard tabular invoices
- Extensible `InvoiceParserEngine` orchestrating parser strategies and fallback hierarchy
- Automatic supplier lookup by VKN/TCKN or trade name, and canonical product auto-mapping via existing `supplier_products` mappings
- Invoice and line item confidence scores and warning messages persisted in SQLite and surfaced in UI
- Reparse endpoint (`POST /v1/invoices/:id/reparse`) to re-extract draft invoices with updated or alternate parsers
- Mobile PDF file picker, realistic GİB E-Arşiv test invoice generator, parser type pills, confidence badges, item warning boxes, and reparse button
- Complete verification suite passing (`npm run check` with 54/54 tests passing, clean linting, typechecking, and builds)

## Pending

- Production authentication/token verification
- PostgreSQL production adapter and deployment infrastructure
- Multi-device synchronization, conflict resolution, and background sync outbox (Phase 5)

## Known issues and risks

- Request header identity is development-only and must not be exposed as production authentication.
- SQLite is appropriate for local development; production concurrency and backups require the planned PostgreSQL adapter.
- `npm audit --omit=dev` reports 10 moderate advisories in Expo CLI/config transitive tooling; tracked pending upstream Expo updates.

## Recommended next tasks (Phase 5)

1. Client sync worker draining `sync_outbox` to server `/v1/sync` endpoint.
2. Server change-tracking cursor generation and delta fetching.
3. Conflict resolution strategy (last-write-wins or branch merging) for simultaneous updates.
