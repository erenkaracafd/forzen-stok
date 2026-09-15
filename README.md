# Peder Stok MVP

Mobile-first purchase-memory foundation for quickly finding products, suppliers, and historical purchase prices. The repository currently contains **Phase 1, Phase 2, Phase 3, and Phase 4 complete**.

## Technology stack

- **Mobile:** Expo 57, React Native, TypeScript, Expo SQLite
- **API:** Fastify 5, TypeScript, Zod
- **Parser:** Pure TypeScript / JavaScript `unpdf` engine with GİB E-Arşiv and generic table parsers
- **Database:** SQLite for a zero-service local setup, using versioned SQL migrations and repository interfaces
- **Shared code:** npm workspaces for contracts, domain ports, PDF parser, and persistence
- **Quality:** Vitest, ESLint, TypeScript, tsup

The end-user interface is Turkish (app visible name: **Stok Takip**). User-visible copy is centralized under `apps/mobile/src/i18n`, with `tr-TR` as the formatting and search locale. Code identifiers and technical contracts remain English.

SQLite is the runtime database. The schema uses UUIDs, portable value representations, explicit foreign keys, and account-scoped uniqueness. Persistence is hidden behind domain repositories so a production PostgreSQL adapter can be added without changing API or UI contracts.

## Repository layout

```text
apps/
  api/                 Fastify HTTP API and composition root
  mobile/              Expo/React Native application and local cache
packages/
  contracts/           Shared Zod API schemas and inferred types
  domain/              Domain ports, identity, decimal math, and sync boundaries
  parser/              PDF text extraction (unpdf), GİB E-Arşiv & table parser engine
  database/            SQLite adapter and versioned migrations
```

## Run locally

Prerequisites: Node.js 24+ and npm 11+.

```bash
npm install
npm run db:migrate
npm run dev
```

The API listens on `http://localhost:3000`. Expo opens its development server separately. Copy `.env.example` to `.env` if overrides are needed. On a physical phone, set `EXPO_PUBLIC_API_URL` to the computer's LAN address instead of `localhost`.

The development composition root seeds one local account/user. API requests carry their UUIDs in `x-account-id` and `x-user-id`; this is an explicit authentication seam, not production authentication.

## Available API

- `GET /health`
- `GET|POST /v1/products`
- `GET|PUT|DELETE /v1/products/:id`
- `GET /v1/products/:id/purchases`
- `GET|POST /v1/suppliers`
- `GET|PUT|DELETE /v1/suppliers/:id`
- `GET /v1/suppliers/:id/purchases`
- `GET|POST /v1/suppliers/:id/products`
- `DELETE /v1/supplier-products/:id`
- `GET|POST /v1/purchases`
- `GET|POST /v1/currency-rates`
- `POST /v1/invoices/upload`
- `GET /v1/invoices`
- `GET|PATCH|DELETE /v1/invoices/:id`
- `POST /v1/invoices/:id/items`
- `PATCH|DELETE /v1/invoices/:id/items/:itemId`
- `POST /v1/invoices/:id/confirm`
- `POST /v1/invoices/:id/reparse`

Search supports names, primary product codes, aliases, tax numbers, and mapped supplier product identifiers. The create endpoints accept client-generated UUIDs for offline synchronization.

## Quality commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check
```

GitHub Actions runs `npm ci` and `npm run check` for every push and pull request targeting `main`.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for current architecture and [PROJECT_STATUS.md](./PROJECT_STATUS.md) for the phase boundary.
