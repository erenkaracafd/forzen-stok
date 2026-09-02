# Project Status

## Current phase

**Phase 1 — Foundation and Domain Model: complete**

**Phase 2 has NOT started.**

## Completed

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

## Pending

- Production authentication/token verification
- PostgreSQL production adapter and deployment infrastructure
- Full supplier/product update/archive flows and supplier-product mapping UI (Phase 2)
- Manual purchases, purchase history, historical currency conversion, and price comparisons (Phase 2)
- PDF upload/review/confirmation (Phase 3)
- Parsing engine (Phase 4)
- Complete outbox execution, conflict handling, and multi-device synchronization (Phase 5)

## Known issues and risks

- Request header identity is development-only and must not be exposed as production authentication.
- SQLite is appropriate for local Phase 1 development; production concurrency and backups require the planned PostgreSQL adapter.
- The local cache currently falls back after request failure but does not yet execute queued mutations.
- Decimal values are safely stored as strings, but arithmetic/rounding policy belongs in Phase 2 domain services.
- Real supplier PDF samples are not yet available, so parser and discount/VAT behavior remain intentionally unimplemented.
- `npm audit --omit=dev` reports 10 moderate advisories in Expo CLI/config transitive tooling; npm's proposed automatic fix is an unsafe downgrade to Expo 46, so these remain tracked pending upstream Expo updates.
- Database triggers enforce required field presence for confirmed invoice lines, while complete decimal/business-rule enforcement remains the responsibility of the future transactional Phase 3 confirmation service using the strict shared schema.

## Recommended next tasks (Phase 2)

1. Define `PurchaseRecord` contracts and an explicit decimal/rounding policy.
2. Add supplier/product update and archive operations plus supplier-product mapping.
3. Implement a transaction-safe manual purchase service and inbound stock movement generation.
4. Add a replaceable currency-rate provider with manual-rate fallback and source labeling.
5. Build product and supplier detail screens with purchase history.
6. Add same-currency and historical-TRY comparison tests before adding UI warnings.
